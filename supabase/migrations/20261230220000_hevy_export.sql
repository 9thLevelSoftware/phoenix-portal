-- Hevy export, part 1 of 4 (issue #1557): schema, state rules, claim and
-- completion functions, and an INACTIVE worker job. Sends nothing.
--
-- Completed routine workouts are queued by a trigger on workout_sessions and
-- later sent to Hevy by the hevy-export Edge worker (part 2). Until part 2
-- ships and the job is activated, rows only accumulate, and nothing reaches
-- Hevy. Idempotent: safe to re-run.
--
-- Signoff corrections applied here (signoff.md, binding):
--   C-S1 turning sending off settles every leftover row (pending/unposted ->
--        skipped; posted-but-unconfirmed -> dead/unconfirmed) in one tx;
--   C-S2 off->on and resume after a lapsed plan settle leftovers first, so
--        cancelled workouts are not revived by a later enabled_at change;
--   C-S3 a change of Hevy account strands posted rows (dead/unconfirmed); only
--        never-posted rows may move to the new account;
--   C-S6 the saved profile id is supplied by the caller, which must read the
--        real id from the server; leases fence concurrent workers per user.
--   Pause rules: a broken key, changed account or exercise limit keeps
--        queuing (C3); a lapsed subscription does not.

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.hevy_export_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  enabled_at timestamptz,
  is_private boolean NOT NULL DEFAULT true,
  visible_to_followers boolean NOT NULL DEFAULT false,
  local_profile_id text NOT NULL DEFAULT 'default',
  hevy_user_id text,
  paused_reason text CHECK (paused_reason IN (
    'auth_failed', 'account_changed', 'subscription_lapsed', 'exercise_limit'
  )),
  lease_owner text,
  lease_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hevy_export_settings_enabled_needs_account CHECK (
    NOT enabled OR (enabled_at IS NOT NULL AND hevy_user_id IS NOT NULL)
  )
);
COMMENT ON TABLE public.hevy_export_settings IS
  'Per-user Hevy export switch (issue #1557). Off by default. Written only by service-role functions.';

CREATE TABLE IF NOT EXISTS public.hevy_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Deliberately not a foreign key: the ledger outlives a deleted session.
  session_id uuid NOT NULL,
  export_ref uuid NOT NULL DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN (
    'pending', 'sending', 'confirming', 'sent', 'skipped', 'dead'
  )),
  hevy_user_id text,
  hevy_workout_id text,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  first_post_at timestamptz,
  last_error_code text CHECK (last_error_code IS NULL OR last_error_code ~ '^[a-z0-9_]{1,64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  CONSTRAINT hevy_exports_user_session_key UNIQUE (user_id, session_id)
);
CREATE INDEX IF NOT EXISTS hevy_exports_due_idx ON public.hevy_exports (user_id, next_attempt_at)
  WHERE status IN ('pending', 'confirming');
CREATE INDEX IF NOT EXISTS hevy_exports_workout_idx ON public.hevy_exports (user_id, hevy_workout_id);
CREATE INDEX IF NOT EXISTS hevy_exports_ref_idx ON public.hevy_exports (user_id, export_ref);
COMMENT ON TABLE public.hevy_exports IS
  'Outbox and ledger for Hevy export (issue #1557). One row per session. Rows with first_post_at are never deleted: the import guard needs them.';

CREATE TABLE IF NOT EXISTS public.hevy_exercise_map (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hevy_user_id text NOT NULL,
  phoenix_key text NOT NULL,
  hevy_template_id text NOT NULL,
  source text NOT NULL DEFAULT 'auto' CHECK (source IN ('auto', 'user')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, hevy_user_id, phoenix_key)
);
COMMENT ON TABLE public.hevy_exercise_map IS
  'Phoenix exercise -> Hevy custom exercise template, per Hevy account (issue #1557).';

ALTER TABLE public.hevy_export_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hevy_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hevy_exercise_map ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own hevy export settings" ON public.hevy_export_settings;
CREATE POLICY "Users can view own hevy export settings" ON public.hevy_export_settings
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can view own hevy exports" ON public.hevy_exports;
CREATE POLICY "Users can view own hevy exports" ON public.hevy_exports
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.hevy_export_settings, public.hevy_exports, public.hevy_exercise_map
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.hevy_export_settings, public.hevy_exports TO authenticated;
GRANT ALL ON TABLE public.hevy_export_settings, public.hevy_exports, public.hevy_exercise_map TO service_role;

-- ---------------------------------------------------------------------------
-- 2. Settling rules (C-S1, C-S3). Internal; not callable by any API role.
-- ---------------------------------------------------------------------------

-- Turning sending off (or a lapse, or a disconnect) leaves no Hevy request
-- that can still start: never-posted rows are skipped, and rows that may
-- already exist in Hevy become "Not confirmed" for the person to check.
CREATE OR REPLACE FUNCTION private.hevy_export_settle(p_user_id uuid, p_skip_code text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_skipped integer;
  v_dead integer;
BEGIN
  UPDATE public.hevy_exports
     SET status = 'skipped', last_error_code = p_skip_code, claimed_at = NULL
   WHERE user_id = p_user_id
     AND (status = 'pending' OR (status = 'sending' AND first_post_at IS NULL));
  GET DIAGNOSTICS v_skipped = ROW_COUNT;

  UPDATE public.hevy_exports
     SET status = 'dead', last_error_code = 'unconfirmed', claimed_at = NULL
   WHERE user_id = p_user_id
     AND (status = 'confirming' OR (status = 'sending' AND first_post_at IS NOT NULL));
  GET DIAGNOSTICS v_dead = ROW_COUNT;

  RETURN v_skipped + v_dead;
END
$$;

-- C-S3: rows posted for another account can never be confirmed against the
-- new one, so they become "Not confirmed". Unposted rows are left alone.
CREATE OR REPLACE FUNCTION private.hevy_export_strand_other_account(p_user_id uuid, p_hevy_user_id text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rows integer;
BEGIN
  UPDATE public.hevy_exports
     SET status = 'dead', last_error_code = 'unconfirmed', claimed_at = NULL
   WHERE user_id = p_user_id
     AND status IN ('sending', 'confirming')
     AND first_post_at IS NOT NULL
     AND hevy_user_id IS DISTINCT FROM p_hevy_user_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END
$$;

-- ---------------------------------------------------------------------------
-- 3. Queue trigger. Errors are warnings: a phone sync never fails because of
--    the export queue (same contract as webhook completion capture).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.enqueue_hevy_export()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.hevy_exports (user_id, session_id, next_attempt_at)
  SELECT NEW.user_id, NEW.id, pg_catalog.now() + interval '2 minutes'
    FROM public.hevy_export_settings s
   WHERE s.user_id = NEW.user_id
     AND s.enabled
     -- a broken key, changed account or exercise limit still queues; only a
     -- lapsed plan does not (correction C3)
     AND s.paused_reason IS DISTINCT FROM 'subscription_lapsed'
     AND NEW.completed_at >= s.enabled_at
     AND NEW.routine_session_id IS NOT NULL            -- release 1: routines only
     AND coalesce(NEW.local_profile_id, 'default') = s.local_profile_id
  ON CONFLICT (user_id, session_id) DO NOTHING;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING '[HEVY_EXPORT] enqueue failed: %', SQLSTATE;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION private.enqueue_hevy_export() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS hevy_export_capture_completion ON public.workout_sessions;
CREATE TRIGGER hevy_export_capture_completion
  AFTER UPDATE OF completed_at ON public.workout_sessions
  FOR EACH ROW WHEN (OLD.completed_at IS NULL AND NEW.completed_at IS NOT NULL)
  EXECUTE FUNCTION private.enqueue_hevy_export();

-- ---------------------------------------------------------------------------
-- 4. Settings functions (called by hevy-export-settings in part 2)
-- ---------------------------------------------------------------------------

-- Turn on, or resume after a lapse. The caller has checked FLAME and the key
-- and has read the real profile id (C-S6). Turning on starts clean (C-S2).
CREATE OR REPLACE FUNCTION public.hevy_export_enable(
  p_user_id uuid,
  p_profile_id text,
  p_hevy_user_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_enabled boolean;
  v_paused text;
  v_hevy text;
BEGIN
  IF p_user_id IS NULL OR coalesce(btrim(p_profile_id), '') = '' OR coalesce(btrim(p_hevy_user_id), '') = '' THEN
    RAISE EXCEPTION 'hevy_export_enable: user, profile and Hevy account are required'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.hevy_export_settings (user_id) VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT s.enabled, s.paused_reason, s.hevy_user_id
    INTO v_enabled, v_paused, v_hevy
    FROM public.hevy_export_settings s
   WHERE s.user_id = p_user_id
     FOR UPDATE;

  IF NOT v_enabled OR v_paused = 'subscription_lapsed' THEN
    PERFORM private.hevy_export_settle(p_user_id, 'export_off');
  END IF;

  IF v_hevy IS NOT NULL AND v_hevy <> p_hevy_user_id THEN
    PERFORM private.hevy_export_strand_other_account(p_user_id, p_hevy_user_id);
  END IF;

  UPDATE public.hevy_export_settings
     SET enabled = true,
         enabled_at = pg_catalog.now(),
         local_profile_id = p_profile_id,
         hevy_user_id = p_hevy_user_id,
         paused_reason = NULL,
         updated_at = pg_catalog.now()
   WHERE user_id = p_user_id;
END
$$;

-- Turn off. Always works, even when the plan has lapsed (C-S1).
CREATE OR REPLACE FUNCTION public.hevy_export_disable(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.hevy_export_settings
     SET enabled = false,
         paused_reason = NULL,
         lease_owner = NULL,
         lease_expires_at = NULL,
         updated_at = pg_catalog.now()
   WHERE user_id = p_user_id;
  PERFORM private.hevy_export_settle(p_user_id, 'export_off');
END
$$;

-- The worker saw a different Hevy account on /v1/user/info (correction C3 in
-- the integration model's account rules). Pause, strand posted rows, and wait
-- for the person to confirm the account. Unposted rows keep queuing.
CREATE OR REPLACE FUNCTION public.hevy_export_account_changed(p_user_id uuid, p_new_hevy_user_id text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rows integer;
BEGIN
  IF coalesce(btrim(p_new_hevy_user_id), '') = '' THEN
    RAISE EXCEPTION 'hevy_export_account_changed: new Hevy account is required' USING ERRCODE = '22023';
  END IF;
  UPDATE public.hevy_export_settings
     SET paused_reason = 'account_changed', updated_at = pg_catalog.now()
   WHERE user_id = p_user_id AND enabled;
  v_rows := private.hevy_export_strand_other_account(p_user_id, p_new_hevy_user_id);
  RETURN v_rows;
END
$$;

-- ---------------------------------------------------------------------------
-- 5. Worker functions (service role only; called by hevy-export in part 2)
-- ---------------------------------------------------------------------------

-- Claim due rows for up to p_users users, p_per_user rows each. One worker
-- per user through a lease. Lapsed users are paused and settled here, and
-- nothing is claimed for them. Other pauses keep their rows waiting (C3).
CREATE OR REPLACE FUNCTION public.hevy_export_claim(
  p_worker text,
  p_users integer,
  p_per_user integer,
  p_lease_seconds integer
)
RETURNS SETOF public.hevy_exports
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lease interval;
  u record;
BEGIN
  IF coalesce(btrim(p_worker), '') = '' OR p_users < 1 OR p_per_user < 1 OR p_lease_seconds < 1 THEN
    RAISE EXCEPTION 'hevy_export_claim: worker, users, rows and lease must be positive' USING ERRCODE = '22023';
  END IF;
  v_lease := pg_catalog.make_interval(secs => p_lease_seconds);

  -- A worker that died mid-send: a row never posted is safe to retry; a row
  -- that was posted must be confirmed in Hevy before anything else.
  UPDATE public.hevy_exports e
     SET status = CASE WHEN e.first_post_at IS NULL THEN 'pending' ELSE 'confirming' END,
         claimed_at = NULL
   WHERE e.status = 'sending'
     AND e.claimed_at < pg_catalog.now() - v_lease;

  FOR u IN
    SELECT s.user_id
      FROM public.hevy_export_settings s
     WHERE s.enabled
       AND s.paused_reason IS NULL
       AND (s.lease_expires_at IS NULL OR s.lease_expires_at < pg_catalog.now())
       AND EXISTS (
         SELECT 1 FROM public.hevy_exports e
          WHERE e.user_id = s.user_id
            AND e.status IN ('pending', 'confirming')
            AND e.next_attempt_at <= pg_catalog.now()
       )
     ORDER BY s.user_id
     LIMIT p_users
     FOR UPDATE OF s SKIP LOCKED
  LOOP
    IF public.subscription_tier_for(u.user_id) NOT IN ('FLAME', 'INFERNO') THEN
      UPDATE public.hevy_export_settings
         SET paused_reason = 'subscription_lapsed', updated_at = pg_catalog.now()
       WHERE user_id = u.user_id;
      PERFORM private.hevy_export_settle(u.user_id, 'subscription_lapsed');
      CONTINUE;
    END IF;

    UPDATE public.hevy_export_settings
       SET lease_owner = p_worker,
           lease_expires_at = pg_catalog.now() + v_lease
     WHERE user_id = u.user_id;

    RETURN QUERY
      UPDATE public.hevy_exports e
         SET status = CASE WHEN e.status = 'pending' THEN 'sending' ELSE e.status END,
             claimed_at = pg_catalog.now(),
             attempt_count = e.attempt_count + 1
       WHERE e.id IN (
         SELECT d.id FROM public.hevy_exports d
          WHERE d.user_id = u.user_id
            AND d.status IN ('pending', 'confirming')
            AND d.next_attempt_at <= pg_catalog.now()
          ORDER BY d.next_attempt_at, d.id
          LIMIT p_per_user
          FOR UPDATE SKIP LOCKED
       )
       RETURNING e.*;
  END LOOP;
END
$$;

-- Write-ahead marker: first_post_at is committed BEFORE the POST. Returns
-- false, and the caller must not send, when the row is no longer this
-- attempt's `sending` row, sending is off, or the account is not the one
-- the row was claimed for.
CREATE OR REPLACE FUNCTION public.mark_hevy_export_posting(
  p_id uuid,
  p_attempt integer,
  p_hevy_user_id text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  UPDATE public.hevy_exports e
     SET first_post_at = coalesce(e.first_post_at, pg_catalog.now()),
         hevy_user_id = p_hevy_user_id
   WHERE e.id = p_id
     AND e.attempt_count = p_attempt
     AND e.status = 'sending'
     AND EXISTS (
       SELECT 1 FROM public.hevy_export_settings s
        WHERE s.user_id = e.user_id
          AND s.enabled
          AND s.hevy_user_id = p_hevy_user_id
     )
  RETURNING e.id INTO v_id;
  RETURN v_id IS NOT NULL;
END
$$;

-- Record an attempt's result. Only the matching attempt may write (as
-- complete_webhook_delivery does). A successful POST is accepted even after
-- the row was settled to dead/unconfirmed, so its id is saved (C-S1). The
-- user's lease is released once nothing of theirs is still sending.
CREATE OR REPLACE FUNCTION public.complete_hevy_export(
  p_id uuid,
  p_attempt integer,
  p_result text,
  p_hevy_workout_id text DEFAULT NULL,
  p_error_code text DEFAULT NULL,
  p_retry_at timestamptz DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid;
BEGIN
  IF p_error_code IS NOT NULL AND p_error_code !~ '^[a-z0-9_]{1,64}$' THEN
    RAISE EXCEPTION 'complete_hevy_export: invalid error code' USING ERRCODE = '22023';
  END IF;

  IF p_result = 'sent' THEN
    IF coalesce(btrim(p_hevy_workout_id), '') = '' THEN
      RAISE EXCEPTION 'complete_hevy_export: sent needs the Hevy workout id' USING ERRCODE = '22023';
    END IF;
    UPDATE public.hevy_exports e
       SET status = 'sent', hevy_workout_id = p_hevy_workout_id,
           sent_at = pg_catalog.now(), last_error_code = NULL, claimed_at = NULL
     WHERE e.id = p_id AND e.attempt_count = p_attempt
       AND (e.status IN ('sending', 'confirming')
            OR (e.status = 'dead' AND e.last_error_code = 'unconfirmed'))
     RETURNING e.user_id INTO v_user;

  ELSIF p_result = 'pending' THEN
    UPDATE public.hevy_exports e
       SET status = 'pending', next_attempt_at = coalesce(p_retry_at, pg_catalog.now()),
           claimed_at = NULL, last_error_code = p_error_code
     WHERE e.id = p_id AND e.attempt_count = p_attempt
       AND e.status = 'sending' AND e.first_post_at IS NULL
     RETURNING e.user_id INTO v_user;

  ELSIF p_result = 'confirming' THEN
    UPDATE public.hevy_exports e
       SET status = 'confirming', next_attempt_at = coalesce(p_retry_at, pg_catalog.now()),
           claimed_at = NULL, last_error_code = p_error_code
     WHERE e.id = p_id AND e.attempt_count = p_attempt
       AND e.status IN ('sending', 'confirming') AND e.first_post_at IS NOT NULL
     RETURNING e.user_id INTO v_user;

  ELSIF p_result = 'skipped' THEN
    UPDATE public.hevy_exports e
       SET status = 'skipped', last_error_code = p_error_code, claimed_at = NULL
     WHERE e.id = p_id AND e.attempt_count = p_attempt
       AND e.status = 'sending' AND e.first_post_at IS NULL
     RETURNING e.user_id INTO v_user;

  ELSIF p_result = 'dead' THEN
    UPDATE public.hevy_exports e
       SET status = 'dead', last_error_code = p_error_code, claimed_at = NULL
     WHERE e.id = p_id AND e.attempt_count = p_attempt
       AND e.status IN ('sending', 'confirming')
     RETURNING e.user_id INTO v_user;

  ELSE
    RAISE EXCEPTION 'complete_hevy_export: unknown result %', p_result USING ERRCODE = '22023';
  END IF;

  IF v_user IS NULL THEN
    RETURN false;
  END IF;

  UPDATE public.hevy_export_settings s
     SET lease_owner = NULL, lease_expires_at = NULL
   WHERE s.user_id = v_user
     AND NOT EXISTS (
       SELECT 1 FROM public.hevy_exports x
        WHERE x.user_id = v_user AND x.status = 'sending'
     );
  RETURN true;
END
$$;

-- ---------------------------------------------------------------------------
-- 6. disconnect_integration: same signature, and a Hevy branch that settles
--    the export like a switch-off (C-S1). Keeps sent rows.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.disconnect_integration(
  p_user_id UUID,
  p_provider TEXT,
  p_timestamp TIMESTAMPTZ
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.oauth_tokens
  WHERE user_id = p_user_id
    AND provider = p_provider;

  UPDATE public.user_integrations
  SET status = 'disconnected',
      connected_at = NULL,
      provider_user_id = NULL,
      error_message = NULL
  WHERE user_id = p_user_id
    AND provider = p_provider;

  UPDATE public.sync_queue
  SET status = 'failed',
      error_message = 'Integration disconnected by user',
      completed_at = p_timestamp
  WHERE user_id = p_user_id
    AND provider = p_provider
    AND status IN ('pending', 'processing');

  IF p_provider = 'hevy' THEN
    UPDATE public.hevy_export_settings
       SET enabled = false, paused_reason = NULL,
           lease_owner = NULL, lease_expires_at = NULL,
           updated_at = pg_catalog.now()
     WHERE user_id = p_user_id;
    PERFORM private.hevy_export_settle(p_user_id, 'disconnected');
  END IF;
END
$$;
REVOKE ALL ON FUNCTION public.disconnect_integration(UUID, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.disconnect_integration(UUID, TEXT, TIMESTAMPTZ) TO service_role;

-- Every new public function: service role only.
REVOKE ALL ON FUNCTION private.hevy_export_settle(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.hevy_export_strand_other_account(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.hevy_export_enable(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hevy_export_disable(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hevy_export_account_changed(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hevy_export_claim(text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_hevy_export_posting(uuid, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_hevy_export(uuid, integer, text, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hevy_export_enable(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.hevy_export_disable(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.hevy_export_account_changed(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.hevy_export_claim(text, integer, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_hevy_export_posting(uuid, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_hevy_export(uuid, integer, text, text, text, timestamptz) TO service_role;

-- ---------------------------------------------------------------------------
-- 7. Worker job, created INACTIVE. Follows private.schedule_webhook_jobs.
--    Activation is an operator step after part 2 is deployed.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.schedule_hevy_export_job()
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  v_jobid bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE NOTICE 'pg_cron not installed; skip scheduling hevy-export';
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p
                   JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
                  WHERE n.nspname = 'cron' AND p.proname = 'schedule') THEN
    RAISE NOTICE 'pg_cron schema not usable; skip scheduling hevy-export';
    RETURN;
  END IF;

  EXECUTE 'SELECT jobid FROM cron.job WHERE jobname = $1 ORDER BY jobid LIMIT 1'
    INTO v_jobid USING 'hevy-export';

  IF v_jobid IS NULL THEN
    EXECUTE 'SELECT cron.schedule($1, $2, $3)'
      INTO v_jobid
      USING 'hevy-export', '* * * * *',
            'SELECT private.invoke_edge_function(''hevy-export'', ''{}''::jsonb)';
    -- The Edge Function ships in part 2; an active job would only collect 404s.
    EXECUTE 'SELECT cron.alter_job($1, active := false)' USING v_jobid;
    RAISE NOTICE 'hevy-export scheduled INACTIVE; activate with cron.alter_job(%, active := true) after deploying hevy-export', v_jobid;
  END IF;
END
$fn$;
REVOKE ALL ON FUNCTION private.schedule_hevy_export_job() FROM PUBLIC, anon, authenticated, service_role;

SELECT private.schedule_hevy_export_job();

-- ---------------------------------------------------------------------------
-- 8. Self-check: nothing added here may be reachable from the browser beyond
--    the two owner SELECTs, and the queue trigger must exist.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_offenders text;
BEGIN
  SELECT string_agg(format('%s/%s', p.oid::regprocedure, r.rolname), ', ')
    INTO v_offenders
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    CROSS JOIN (VALUES ('anon'), ('authenticated')) AS r(rolname)
   WHERE (
       (n.nspname = 'public'
         AND p.proname IN ('hevy_export_enable', 'hevy_export_disable',
                           'hevy_export_account_changed', 'hevy_export_claim',
                           'mark_hevy_export_posting', 'complete_hevy_export'))
       OR (n.nspname = 'private'
         AND p.proname IN ('hevy_export_settle', 'hevy_export_strand_other_account',
                           'enqueue_hevy_export', 'schedule_hevy_export_job'))
     )
     AND has_function_privilege(r.rolname, p.oid, 'EXECUTE');
  IF v_offenders IS NOT NULL THEN
    RAISE EXCEPTION 'hevy export: functions executable by %', v_offenders USING ERRCODE = '42501';
  END IF;

  SELECT string_agg(format('%s/%s/%s', t.relname, r.rolname, priv.name), ', ')
    INTO v_offenders
    FROM (VALUES ('public.hevy_export_settings'), ('public.hevy_exports'),
                 ('public.hevy_exercise_map')) AS t(relname)
    CROSS JOIN (VALUES ('anon'), ('authenticated')) AS r(rolname)
    CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) AS priv(name)
   WHERE has_table_privilege(r.rolname, t.relname, priv.name)
     AND NOT (
       r.rolname = 'authenticated' AND priv.name = 'SELECT'
       AND t.relname IN ('public.hevy_export_settings', 'public.hevy_exports')
     );
  IF v_offenders IS NOT NULL THEN
    RAISE EXCEPTION 'hevy export: table privileges granted to %', v_offenders USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
     WHERE tgname = 'hevy_export_capture_completion'
       AND tgrelid = 'public.workout_sessions'::regclass
  ) THEN
    RAISE EXCEPTION 'hevy export: capture trigger missing';
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
