-- Two plans (owner decision, 2026-12-30): INFERNO is no longer sold and
-- everything it unlocked is part of FLAME. The tier value stays valid and
-- ranks above FLAME, so anyone still on it keeps everything.
--
--   1. Force-curve and biomechanics reads (20260920003800, 20260925200000):
--      the SELECT policies ask for FLAME instead of INFERNO. Everything else
--      about them is unchanged: owner only, one permissive read path per
--      table, initPlan wrappers. rep_telemetry and telemetry_points are
--      security_invoker views and follow their backing tables.
--   2. The VBT 1RM in the two progress RPCs (20260925900000).
--   3. Unlimited active goals; EMBER keeps 3 (20260920001000).
--
-- Widens access only, so it is safe before the web app that offers it. The
-- functions are verbatim copies of their latest definitions apart from the
-- tier. No signature changes, so database.types.ts is unchanged.
--
-- Idempotent: safe to re-run.

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Force-curve and biomechanics reads
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Users can view own set telemetry" ON public.set_telemetry;
CREATE POLICY "Users can view own set telemetry"
  ON public.set_telemetry FOR SELECT
  TO authenticated
  USING (
    (select auth.uid()) = user_id
    AND (select public.user_has_min_tier('FLAME'))
  );

DROP POLICY IF EXISTS "Users can view own telemetry" ON public.rep_telemetry_legacy;
CREATE POLICY "Users can view own telemetry"
  ON public.rep_telemetry_legacy FOR SELECT
  TO authenticated
  USING (
    (select auth.uid()) = user_id
    AND (select public.user_has_min_tier('FLAME'))
  );

DROP POLICY IF EXISTS "Users can view own VBT assessments" ON public.vbt_assessments;
CREATE POLICY "Users can view own VBT assessments"
  ON public.vbt_assessments FOR SELECT
  TO authenticated
  USING (
    (select auth.uid()) = user_id
    AND (select public.user_has_min_tier('FLAME'))
  );

DROP POLICY IF EXISTS "Users can view own phase statistics" ON public.session_phase_statistics;
CREATE POLICY "Users can view own phase statistics"
  ON public.session_phase_statistics FOR SELECT
  TO authenticated
  USING (
    (select auth.uid()) = user_id
    AND (select public.user_has_min_tier('FLAME'))
  );

DROP POLICY IF EXISTS "Users can view own exercise signatures" ON public.exercise_signatures;
CREATE POLICY "Users can view own exercise signatures"
  ON public.exercise_signatures FOR SELECT
  TO authenticated
  USING (
    (select auth.uid()) = user_id
    AND (select public.user_has_min_tier('FLAME'))
  );

COMMENT ON TABLE public.set_telemetry IS
  'Force-curve samples, one row per set as aligned arrays ordered by (timestamp_ms, id). Read per sample through the rep_telemetry view. FLAME-gated since 20261230210000.';
COMMENT ON VIEW public.rep_telemetry IS
  'One row per force-curve sample, over set_telemetry plus unfolded legacy rows. security_invoker: inherits the FLAME read gate (20261230210000).';

-- ---------------------------------------------------------------------------
-- 2. VBT 1RM in the progress RPCs
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.exercise_progress_series(
  p_exercise text,
  p_profile_id text DEFAULT NULL,
  p_limit integer DEFAULT 500
)
RETURNS SETOF public.exercise_progress
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  -- MATERIALIZED: one entitlement lookup per call, not one per progress row.
  WITH gate AS MATERIALIZED (
    SELECT public.user_has_min_tier('FLAME') AS flame
  )
  -- An explicit allow-list: the row type is kept for the signature, but a
  -- column added to exercise_progress later comes back NULL until it is
  -- deliberately listed here (this function is SECURITY DEFINER).
  SELECT masked.*
  FROM public.exercise_progress ep
  CROSS JOIN gate
  CROSS JOIN LATERAL pg_catalog.jsonb_populate_record(
    NULL::public.exercise_progress,
    pg_catalog.jsonb_build_object(
      'id', ep.id, 'user_id', ep.user_id, 'exercise_name', ep.exercise_name,
      'session_id', ep.session_id, 'recorded_at', ep.recorded_at,
      'max_weight_kg', ep.max_weight_kg, 'total_volume_kg', ep.total_volume_kg,
      'estimated_1rm_kg', ep.estimated_1rm_kg, 'max_reps', ep.max_reps,
      'set_count', ep.set_count, 'local_profile_id', ep.local_profile_id,
      'exercise_id', ep.exercise_id,
      'velocity_estimated_1rm_kg',
        CASE WHEN gate.flame THEN ep.velocity_estimated_1rm_kg END
    )
  ) AS masked
  WHERE ep.user_id = auth.uid()
    AND ep.exercise_name = p_exercise
    AND (p_profile_id IS NULL OR ep.local_profile_id = p_profile_id)
  ORDER BY ep.recorded_at DESC, ep.id DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 500), 1), 1000);
$$;

COMMENT ON FUNCTION public.exercise_progress_series(text, text, integer) IS
  'Caller-scoped (auth.uid()): newest exercise_progress rows for one exercise, recorded_at DESC, id DESC. Limit clamped 1..1000 (NULL/default 500). SECURITY DEFINER only to read velocity_estimated_1rm_kg, which is null below FLAME.';

REVOKE ALL ON FUNCTION public.exercise_progress_series(text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.exercise_progress_series(text, text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.exercise_progress_series_many(
  p_exercises text[] DEFAULT NULL,
  p_profile_id text DEFAULT NULL,
  p_limit_per_exercise integer DEFAULT 100
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  -- MATERIALIZED: one entitlement lookup per call, not one per progress row.
  WITH gate AS MATERIALIZED (
    SELECT public.user_has_min_tier('FLAME') AS flame
  )
  , ranked AS (
    SELECT
      ep.*,
      ROW_NUMBER() OVER (
        PARTITION BY ep.exercise_name
        ORDER BY ep.recorded_at DESC, ep.id DESC
      ) AS rn
    FROM public.exercise_progress ep
    WHERE ep.user_id = auth.uid()
      AND (p_exercises IS NULL OR ep.exercise_name = ANY (p_exercises))
      AND (p_profile_id IS NULL OR ep.local_profile_id = p_profile_id)
  )
  , grouped AS (
    SELECT
      r.exercise_name,
      max(r.recorded_at) AS latest_recorded_at,
      -- The same explicit allow-list as exercise_progress_series.
      jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', r.id, 'user_id', r.user_id, 'exercise_name', r.exercise_name,
          'session_id', r.session_id, 'recorded_at', r.recorded_at,
          'max_weight_kg', r.max_weight_kg, 'total_volume_kg', r.total_volume_kg,
          'estimated_1rm_kg', r.estimated_1rm_kg, 'max_reps', r.max_reps,
          'set_count', r.set_count, 'local_profile_id', r.local_profile_id,
          'exercise_id', r.exercise_id,
          'velocity_estimated_1rm_kg',
            CASE WHEN gate.flame THEN r.velocity_estimated_1rm_kg END
        )
        ORDER BY r.recorded_at DESC, r.id DESC
      ) AS rows
    FROM ranked r
    CROSS JOIN gate
    WHERE r.rn <= LEAST(GREATEST(COALESCE(p_limit_per_exercise, 100), 1), 1000)
    GROUP BY r.exercise_name
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'exercise_name', g.exercise_name,
        'latest_recorded_at', g.latest_recorded_at,
        'rows', g.rows
      )
      ORDER BY g.latest_recorded_at DESC, g.exercise_name ASC
    ),
    '[]'::jsonb
  )
  FROM grouped g;
$$;

COMMENT ON FUNCTION public.exercise_progress_series_many(text[], text, integer) IS
  'Caller-scoped (auth.uid()): one JSONB array of exercise groups, each with its newest exercise_progress rows (recorded_at DESC, id DESC). Per-exercise limit clamped 1..1000 (NULL/default 100). SECURITY DEFINER only to read velocity_estimated_1rm_kg, which is null below FLAME.';

REVOKE ALL ON FUNCTION public.exercise_progress_series_many(text[], text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.exercise_progress_series_many(text[], text, integer) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Goal cap
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.check_goal_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  active_count INT;
  max_goals INT;
  tier TEXT;
BEGIN
  -- UPDATE: only a goal that becomes active counts against the cap. Editing
  -- an active goal, or archiving/completing one, is not capped.
  IF TG_OP = 'UPDATE'
     AND NOT (NEW.status = 'active' AND OLD.status IS DISTINCT FROM 'active') THEN
    RETURN NEW;
  END IF;

  tier := public.user_subscription_tier();

  -- FLAME and the retired INFERNO: unlimited goals.
  IF tier = 'FLAME' OR tier = 'INFERNO' THEN
    RETURN NEW;
  END IF;

  IF tier = 'EMBER' THEN
    max_goals := 3;
  ELSE
    -- FREE / unknown: no free tier exists, so no goals are allowed.
    max_goals := 0;
  END IF;

  -- Serialise the count-then-write per user for the rest of the
  -- transaction, so concurrent activations cannot both pass the check.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('user_goals:' || NEW.user_id::text, 0)
  );

  -- On UPDATE the row being activated is not yet 'active', so it is not
  -- counted here.
  SELECT COUNT(*) INTO active_count FROM public.user_goals
    WHERE user_id = NEW.user_id AND status = 'active';

  IF active_count >= max_goals THEN
    RAISE EXCEPTION 'Goal limit reached for your subscription tier'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

-- KD-3 3b: trigger function, not callable from the browser.
REVOKE ALL ON FUNCTION public.check_goal_limit() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.check_goal_limit() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_goal_limit() TO service_role;

COMMIT;
