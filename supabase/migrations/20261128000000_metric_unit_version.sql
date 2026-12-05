-- Issue 552: additive nullable provenance; no historical values inferred.
ALTER TABLE public.workout_sessions ADD COLUMN IF NOT EXISTS metric_unit_version smallint;
-- Minted by the Edge per push (not derived from a device clock).
ALTER TABLE public.workout_sessions ADD COLUMN IF NOT EXISTS child_write_token uuid;
ALTER TABLE public.rep_summaries ADD COLUMN IF NOT EXISTS metric_unit_version smallint;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.workout_sessions'::regclass AND conname = 'workout_sessions_metric_unit_version_check') THEN
    ALTER TABLE public.workout_sessions ADD CONSTRAINT workout_sessions_metric_unit_version_check CHECK (metric_unit_version IN (1, 2));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.rep_summaries'::regclass AND conname = 'rep_summaries_metric_unit_version_check') THEN
    ALTER TABLE public.rep_summaries ADD CONSTRAINT rep_summaries_metric_unit_version_check CHECK (metric_unit_version IN (1, 2));
  END IF;
END $$;
-- Preserve known unit-sensitive values while accepting unrelated legacy edits.
CREATE OR REPLACE FUNCTION public.guard_session_metric_unit_version()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- A direct upsert by a pre-token Edge deployment omits BOTH new columns:
  -- PostgreSQL keeps their old values, even as it replaces the metric values.
  IF OLD.child_write_token IS NOT DISTINCT FROM NEW.child_write_token
     AND OLD.metric_unit_version IS NOT DISTINCT FROM NEW.metric_unit_version THEN
    NEW.child_write_token := NULL;
    NEW.metric_unit_version := NULL;
  END IF;
  IF OLD.metric_unit_version IS NOT NULL AND NEW.metric_unit_version IS NULL THEN
    NEW.metric_unit_version := OLD.metric_unit_version;
    NEW.avg_velocity_mps := OLD.avg_velocity_mps;
    NEW.peak_force_n := OLD.peak_force_n;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_session_metric_unit_version ON public.workout_sessions;
CREATE TRIGGER guard_session_metric_unit_version BEFORE UPDATE OF client_updated_at, metric_unit_version ON public.workout_sessions
FOR EACH ROW EXECUTE FUNCTION public.guard_session_metric_unit_version();

CREATE OR REPLACE FUNCTION public.upsert_workout_session_lww(p_rows jsonb)
RETURNS TABLE(id text, accepted boolean, server_updated_at timestamptz)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  rec record;
  v_incoming timestamptz;
  v_stored timestamptz;
BEGIN
  FOR rec IN
    SELECT * FROM jsonb_populate_recordset(NULL::public.workout_sessions, p_rows)
  LOOP
    v_incoming := COALESCE(rec.client_updated_at, rec.updated_at, NOW());

    INSERT INTO public.workout_sessions AS ws (
      id, user_id, local_profile_id, name, notes, started_at, duration_seconds,
      total_volume, set_count, exercise_count, pr_count, routine_name,
      routine_session_id, workout_mode, warmup_reps, working_reps,
      avg_velocity_mps, avg_asymmetry_pct, velocity_loss_pct, dominant_side,
      strength_profile, form_score, deload_warnings, rom_violations,
      spotter_activations, peak_force_n, estimated_calories, heaviest_lift_kg,
      eccentric_load, echo_level, metric_unit_version, child_write_token, updated_at, client_updated_at
    ) VALUES (
      rec.id, rec.user_id, rec.local_profile_id, rec.name, rec.notes,
      COALESCE(rec.started_at, NOW()),
      COALESCE(rec.duration_seconds, 0),
      COALESCE(rec.total_volume, 0),
      COALESCE(rec.set_count, 0),
      COALESCE(rec.exercise_count, 0),
      COALESCE(rec.pr_count, 0),
      rec.routine_name, rec.routine_session_id, rec.workout_mode,
      rec.warmup_reps, rec.working_reps, rec.avg_velocity_mps,
      rec.avg_asymmetry_pct, rec.velocity_loss_pct, rec.dominant_side,
      rec.strength_profile, rec.form_score, rec.deload_warnings,
      rec.rom_violations, rec.spotter_activations, rec.peak_force_n,
      rec.estimated_calories, rec.heaviest_lift_kg, rec.eccentric_load,
      rec.echo_level, rec.metric_unit_version, rec.child_write_token, NOW(), v_incoming
    )
    ON CONFLICT (id) DO UPDATE SET
      name              = EXCLUDED.name,
      notes             = EXCLUDED.notes,
      started_at        = EXCLUDED.started_at,
      duration_seconds  = EXCLUDED.duration_seconds,
      total_volume      = EXCLUDED.total_volume,
      set_count         = EXCLUDED.set_count,
      exercise_count    = EXCLUDED.exercise_count,
      pr_count          = EXCLUDED.pr_count,
      routine_name      = EXCLUDED.routine_name,
      routine_session_id = EXCLUDED.routine_session_id,
      workout_mode      = EXCLUDED.workout_mode,
      warmup_reps       = EXCLUDED.warmup_reps,
      working_reps      = EXCLUDED.working_reps,
      avg_velocity_mps  = EXCLUDED.avg_velocity_mps,
      avg_asymmetry_pct = EXCLUDED.avg_asymmetry_pct,
      velocity_loss_pct = EXCLUDED.velocity_loss_pct,
      dominant_side     = EXCLUDED.dominant_side,
      strength_profile  = EXCLUDED.strength_profile,
      form_score        = EXCLUDED.form_score,
      deload_warnings   = EXCLUDED.deload_warnings,
      rom_violations    = EXCLUDED.rom_violations,
      spotter_activations = EXCLUDED.spotter_activations,
      peak_force_n      = EXCLUDED.peak_force_n,
      estimated_calories = EXCLUDED.estimated_calories,
      heaviest_lift_kg  = EXCLUDED.heaviest_lift_kg,
      eccentric_load    = EXCLUDED.eccentric_load,
      echo_level        = EXCLUDED.echo_level,
      metric_unit_version = EXCLUDED.metric_unit_version,
      child_write_token  = EXCLUDED.child_write_token,
      updated_at        = NOW(),
      client_updated_at = EXCLUDED.client_updated_at
    -- R-13: never write across owners, whatever the Edge pre-check saw.
    WHERE ws.user_id = EXCLUDED.user_id
      AND (COALESCE(ws.client_updated_at, ws.updated_at) IS NULL
           OR COALESCE(ws.client_updated_at, ws.updated_at) <= EXCLUDED.client_updated_at)
    RETURNING ws.client_updated_at INTO v_stored;

    IF FOUND THEN
      RETURN QUERY SELECT rec.id::text, TRUE, v_stored;
    ELSE
      RETURN QUERY
        SELECT rec.id::text, FALSE,
               CASE WHEN ws.user_id = rec.user_id
                    THEN COALESCE(ws.client_updated_at, ws.updated_at) END
          FROM public.workout_sessions ws WHERE ws.id = rec.id;
    END IF;
  END LOOP;
END;
$$;
