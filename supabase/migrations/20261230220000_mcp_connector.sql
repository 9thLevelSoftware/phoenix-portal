-- Claude connector (issue #1558), phase 1: database and token functions.
--
-- Inert on its own. Nothing calls these functions until the phase 2 Edge
-- Functions (`mcp`, `mcp-grants`) deploy, and those ship switched off
-- (MCP_CONNECTOR_RELEASED=false). This file adds:
--
--   1. public.mcp_grants: one row per connected Claude client and profile
--      choice. Owner SELECT only; every write goes through the service role.
--   2. public.mcp_tokens: SHA-256 hashes of single-use codes, access tokens
--      and rotating refresh tokens. No client policy: browser roles cannot
--      read it at all. Raw tokens are never stored.
--   3. Service-role functions: create_mcp_grant (grant + code, with the
--      10-active-connection cap), exchange_mcp_code, refresh_mcp_token and
--      revoke_mcp_grant. Each returns a status and never RAISEs (a RAISE would
--      roll back a revocation).
--   4. private.cleanup_mcp_connector() and a daily pg_cron job that deletes
--      expired tokens and revokes grants that have no unexpired token.
--
-- Rules implemented here (see phoenix-enhancements/.../implementation-spec.md):
--   D6  a profile link cascades on profile delete (never SET NULL, which would
--       widen a one-profile grant to every profile); NULL means "all profiles".
--   D7  at most 10 ACTIVE grants per user. Active = not revoked and holds an
--       unexpired code, access or refresh token. Create runs under a per-user
--       advisory lock.
--   D8  a refresh token rotates. The old one works for 60 seconds after its
--       first use (the first used_at is kept); reuse after that revokes the
--       grant.
--   D12 token functions return a status enum and never RAISE.
--   Signoff 2  abandoned approvals (codes that expired unused) are revoked
--       inside create_mcp_grant before the count, so they cannot use up the cap.
--
-- Token life: code 5 min (single use; a second use revokes the grant), access
-- 1 h, refresh 60 days from issue (rotating, see D8).
--
-- Idempotent: every statement can be re-applied. Rehearse against prod before
-- pushing (CLAUDE.md, Migration Workflow Discipline).

BEGIN;

-- Lock timeouts only apply inside this transaction. The FK adds take a brief
-- lock on local_profiles and auth.users. A lock_timeout failure is a clean
-- retry: the file is one transaction, so nothing was applied.
SET LOCAL lock_timeout = '5s';

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Grants
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mcp_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_id text NOT NULL,
  -- NULL = all profiles. Otherwise a profile id of this user.
  local_profile_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'mcp_grants_profile_fkey'
      AND conrelid = 'public.mcp_grants'::regclass
  ) THEN
    -- Composite FK: a NULL local_profile_id skips the check (MATCH SIMPLE).
    -- CASCADE, never SET NULL: see D6.
    ALTER TABLE public.mcp_grants
      ADD CONSTRAINT mcp_grants_profile_fkey
      FOREIGN KEY (user_id, local_profile_id)
      REFERENCES public.local_profiles (user_id, id)
      ON DELETE CASCADE;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_mcp_grants_user ON public.mcp_grants (user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 2. Tokens (hashes only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mcp_tokens (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  grant_id uuid NOT NULL REFERENCES public.mcp_grants (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('code', 'access', 'refresh')),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  redirect_uri text,
  code_challenge text,
  -- Only codes carry a redirect and a PKCE challenge.
  CHECK ((kind = 'code') = (redirect_uri IS NOT NULL AND code_challenge IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_mcp_tokens_grant ON public.mcp_tokens (grant_id);
CREATE INDEX IF NOT EXISTS idx_mcp_tokens_expires ON public.mcp_tokens (expires_at);

-- ---------------------------------------------------------------------------
-- 3. Privileges and row level security
-- ---------------------------------------------------------------------------
ALTER TABLE public.mcp_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_tokens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.mcp_grants, public.mcp_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.mcp_grants TO authenticated;
GRANT ALL ON public.mcp_grants, public.mcp_tokens TO service_role;

DROP POLICY IF EXISTS "Users can view own mcp grants" ON public.mcp_grants;
CREATE POLICY "Users can view own mcp grants" ON public.mcp_grants
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- No policy on mcp_tokens: RLS is on and no role except service_role can read
-- or write it.

-- ---------------------------------------------------------------------------
-- 4. Functions (service role only; SECURITY INVOKER; status, never RAISE)
-- ---------------------------------------------------------------------------

-- Approval: revoke abandoned approvals, count live connections, then insert
-- the grant and its code. One transaction under a per-user lock (D7, signoff 2).
CREATE OR REPLACE FUNCTION public.create_mcp_grant(
  p_user_id uuid,
  p_client_id text,
  p_local_profile_id text,
  p_code_hash text,
  p_redirect_uri text,
  p_code_challenge text)
RETURNS TABLE (result_status text, result_grant_id uuid)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_active integer;
  v_grant_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('mcp_grants:' || p_user_id::text, 0));

  -- 1. Abandoned approvals (no unexpired token) stop counting at once.
  UPDATE public.mcp_grants g
     SET revoked_at = now()
   WHERE g.user_id = p_user_id
     AND g.revoked_at IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.mcp_tokens t
        WHERE t.grant_id = g.id AND t.expires_at > now());

  -- 2. Count what is left.
  SELECT count(*)::integer INTO v_active
    FROM public.mcp_grants g
   WHERE g.user_id = p_user_id
     AND g.revoked_at IS NULL
     AND EXISTS (
       SELECT 1 FROM public.mcp_tokens t
        WHERE t.grant_id = g.id AND t.expires_at > now());

  -- 3. Refuse at 10 active connections.
  IF v_active >= 10 THEN
    RETURN QUERY SELECT 'limit_reached'::text, NULL::uuid;
    RETURN;
  END IF;

  INSERT INTO public.mcp_grants (user_id, client_id, local_profile_id)
  VALUES (p_user_id, p_client_id, p_local_profile_id)
  RETURNING id INTO v_grant_id;

  INSERT INTO public.mcp_tokens (token_hash, grant_id, kind, expires_at, redirect_uri, code_challenge)
  VALUES (p_code_hash, v_grant_id, 'code', now() + interval '5 minutes', p_redirect_uri, p_code_challenge);

  RETURN QUERY SELECT 'ok'::text, v_grant_id;
END
$$;

-- Code exchange. A second use of a code revokes its grant. Wrong client,
-- redirect or PKCE, or an expired code, returns 'invalid' and issues nothing.
-- IS DISTINCT FROM, never <>: with <> a NULL argument makes the whole check
-- NULL, which IF treats as false, so a missing PKCE proof would be accepted.
CREATE OR REPLACE FUNCTION public.exchange_mcp_code(
  p_code_hash text,
  p_client_id text,
  p_redirect_uri text,
  p_challenge text,
  p_access_hash text,
  p_refresh_hash text)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  t public.mcp_tokens;
  g public.mcp_grants;
BEGIN
  SELECT * INTO t FROM public.mcp_tokens
   WHERE token_hash = p_code_hash AND kind = 'code' FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'invalid';
  END IF;

  SELECT * INTO g FROM public.mcp_grants WHERE id = t.grant_id FOR UPDATE;

  IF t.used_at IS NOT NULL THEN
    UPDATE public.mcp_grants SET revoked_at = coalesce(revoked_at, now()) WHERE id = g.id;
    RETURN 'replayed';
  END IF;

  UPDATE public.mcp_tokens SET used_at = now() WHERE token_hash = p_code_hash;

  IF g.revoked_at IS NOT NULL OR t.expires_at <= now()
     OR g.client_id IS DISTINCT FROM p_client_id
     OR t.redirect_uri IS DISTINCT FROM p_redirect_uri
     OR t.code_challenge IS DISTINCT FROM p_challenge THEN
    RETURN 'invalid';
  END IF;

  INSERT INTO public.mcp_tokens (token_hash, grant_id, kind, expires_at) VALUES
    (p_access_hash, g.id, 'access', now() + interval '1 hour'),
    (p_refresh_hash, g.id, 'refresh', now() + interval '60 days');

  RETURN 'ok';
END
$$;

-- Refresh with rotation (D8). Inside 60 seconds of the first use the old token
-- still works and its used_at is kept (repeats do not extend the window). After
-- that, reuse revokes the grant.
CREATE OR REPLACE FUNCTION public.refresh_mcp_token(
  p_old_hash text,
  p_client_id text,
  p_access_hash text,
  p_refresh_hash text)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  t public.mcp_tokens;
  g public.mcp_grants;
BEGIN
  SELECT * INTO t FROM public.mcp_tokens
   WHERE token_hash = p_old_hash AND kind = 'refresh' FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'invalid';
  END IF;

  SELECT * INTO g FROM public.mcp_grants WHERE id = t.grant_id FOR UPDATE;

  IF g.revoked_at IS NOT NULL OR g.client_id IS DISTINCT FROM p_client_id
     OR t.expires_at <= now() THEN
    RETURN 'invalid';
  END IF;

  IF t.used_at IS NOT NULL AND t.used_at < now() - interval '60 seconds' THEN
    UPDATE public.mcp_grants SET revoked_at = now() WHERE id = g.id;
    RETURN 'replayed';
  END IF;

  UPDATE public.mcp_tokens SET used_at = coalesce(used_at, now()) WHERE token_hash = p_old_hash;

  INSERT INTO public.mcp_tokens (token_hash, grant_id, kind, expires_at) VALUES
    (p_access_hash, g.id, 'access', now() + interval '1 hour'),
    (p_refresh_hash, g.id, 'refresh', now() + interval '60 days');

  RETURN 'ok';
END
$$;

-- Revoke one grant of one user. Works at any plan level and while the
-- connector is switched off (the caller decides; this function only revokes).
CREATE OR REPLACE FUNCTION public.revoke_mcp_grant(p_user_id uuid, p_grant_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_found boolean;
BEGIN
  SELECT true INTO v_found
    FROM public.mcp_grants
   WHERE id = p_grant_id AND user_id = p_user_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'not_found';
  END IF;

  UPDATE public.mcp_grants
     SET revoked_at = coalesce(revoked_at, now())
   WHERE id = p_grant_id;

  RETURN 'ok';
END
$$;

REVOKE ALL ON FUNCTION public.create_mcp_grant(uuid, text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.exchange_mcp_code(text, text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refresh_mcp_token(text, text, text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_mcp_grant(uuid, uuid)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_mcp_grant(uuid, text, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.exchange_mcp_code(text, text, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.refresh_mcp_token(text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.revoke_mcp_grant(uuid, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Daily cleanup (private, owner only). Deletes tokens by expires_at only:
--    a used refresh token stays until it expires, so reuse stays detectable.
--    Then revokes any grant with no unexpired token (abandoned approvals and
--    connections that were never refreshed in 60 days).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.cleanup_mcp_connector()
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $fn$
BEGIN
  DELETE FROM public.mcp_tokens WHERE expires_at <= now();

  UPDATE public.mcp_grants g
     SET revoked_at = now()
   WHERE g.revoked_at IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.mcp_tokens t
        WHERE t.grant_id = g.id AND t.expires_at > now());
END
$fn$;

REVOKE ALL ON FUNCTION private.cleanup_mcp_connector()
  FROM PUBLIC, anon, authenticated, service_role;

-- pg_cron job, scheduled the same way as private.schedule_webhook_jobs().
-- Skipped (with a NOTICE) when pg_cron is absent, e.g. a clean CI apply.
CREATE OR REPLACE FUNCTION private.schedule_mcp_jobs()
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  v_jobid bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE NOTICE 'pg_cron not installed; skip scheduling mcp-connector-cleanup';
    RETURN;
  END IF;

  EXECUTE 'SELECT jobid FROM cron.job WHERE jobname = $1 ORDER BY jobid LIMIT 1'
    INTO v_jobid
    USING 'mcp-connector-cleanup';

  IF v_jobid IS NULL THEN
    EXECUTE 'SELECT cron.schedule($1, $2, $3)'
      INTO v_jobid
      USING 'mcp-connector-cleanup', '23 3 * * *', 'SELECT private.cleanup_mcp_connector()';
  END IF;
END
$fn$;

REVOKE ALL ON FUNCTION private.schedule_mcp_jobs()
  FROM PUBLIC, anon, authenticated, service_role;

SELECT private.schedule_mcp_jobs();

-- ---------------------------------------------------------------------------
-- 6. Self-check: nothing added here may be reachable from the browser.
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
         AND p.proname IN ('create_mcp_grant', 'exchange_mcp_code',
                           'refresh_mcp_token', 'revoke_mcp_grant'))
       OR (n.nspname = 'private'
         AND p.proname IN ('cleanup_mcp_connector', 'schedule_mcp_jobs'))
     )
     AND has_function_privilege(r.rolname, p.oid, 'EXECUTE');

  IF v_offenders IS NOT NULL THEN
    RAISE EXCEPTION 'mcp connector: functions executable by %', v_offenders
      USING ERRCODE = '42501';
  END IF;

  SELECT string_agg(format('%s/%s/%s', t.relname, r.rolname, priv.name), ', ')
    INTO v_offenders
    FROM (VALUES ('public.mcp_grants'), ('public.mcp_tokens')) AS t(relname)
    CROSS JOIN (VALUES ('anon'), ('authenticated')) AS r(rolname)
    CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) AS priv(name)
   WHERE has_table_privilege(r.rolname, t.relname, priv.name)
     AND NOT (
       r.rolname = 'authenticated'
       AND priv.name = 'SELECT'
       AND t.relname = 'public.mcp_grants'
     );

  IF v_offenders IS NOT NULL THEN
    RAISE EXCEPTION 'mcp connector: table privileges too wide: %', v_offenders
      USING ERRCODE = '42501';
  END IF;
END
$$;

COMMIT;
