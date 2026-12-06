-- Issue 552: preserve the existing pull filter and expose row provenance.
DROP FUNCTION IF EXISTS public.get_sessions_excluding_ids(uuid, uuid[], text, timestamptz, uuid, int, timestamptz);

CREATE FUNCTION public.get_sessions_excluding_ids(
    p_user_id UUID,
    p_known_ids UUID[] DEFAULT '{}',
    p_profile_id TEXT DEFAULT NULL,
    p_cursor_updated_at TIMESTAMPTZ DEFAULT NULL,
    p_cursor_id UUID DEFAULT NULL,
    p_limit INT DEFAULT 76,
    p_last_sync_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    user_id UUID,
    name TEXT,
    started_at TIMESTAMPTZ,
    duration_seconds INT,
    total_volume NUMERIC,
    set_count INT,
    exercise_count INT,
    pr_count INT,
    routine_name TEXT,
    workout_mode TEXT,
    routine_session_id TEXT,
    notes TEXT,
    updated_at TIMESTAMPTZ,
    client_updated_at TIMESTAMPTZ,
    avg_velocity_mps REAL,
    avg_asymmetry_pct REAL,
    velocity_loss_pct REAL,
    dominant_side TEXT,
    strength_profile TEXT,
    form_score INT,
    deload_warnings INT,
    rom_violations INT,
    spotter_activations INT,
    peak_force_n REAL,
    estimated_calories REAL,
    heaviest_lift_kg REAL,
    eccentric_load INT,
    echo_level INT,
    warmup_reps INT,
    working_reps INT,
    local_profile_id TEXT,
    metric_unit_version SMALLINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Edge (service_role) reads on behalf of a verified user; anyone else
    -- may only read their own rows. Preserve the guard from the function this
    -- migration replaces.
    IF coalesce(auth.role(), '') <> 'service_role'
       AND p_user_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        ws.id,
        ws.user_id,
        ws.name,
        ws.started_at,
        ws.duration_seconds,
        ws.total_volume,
        ws.set_count,
        ws.exercise_count,
        ws.pr_count,
        ws.routine_name,
        ws.workout_mode,
        ws.routine_session_id,
        ws.notes,
        ws.updated_at,
        ws.client_updated_at,
        ws.avg_velocity_mps,
        ws.avg_asymmetry_pct,
        ws.velocity_loss_pct,
        ws.dominant_side,
        ws.strength_profile,
        ws.form_score,
        ws.deload_warnings,
        ws.rom_violations,
        ws.spotter_activations,
        ws.peak_force_n,
        ws.estimated_calories,
        ws.heaviest_lift_kg,
        ws.eccentric_load,
        ws.echo_level,
        ws.warmup_reps,
        ws.working_reps,
        ws.local_profile_id,
        ws.metric_unit_version
    FROM workout_sessions ws
    WHERE ws.user_id = p_user_id
      -- NEW (not in known IDs) or STALE (updated/started since last sync)
      AND (
          array_length(p_known_ids, 1) IS NULL
          OR ws.id != ALL(p_known_ids)
          OR (
              p_last_sync_at IS NOT NULL
              AND (
                  ws.updated_at > p_last_sync_at
                  OR ws.started_at > p_last_sync_at
              )
          )
      )
      AND (
          p_profile_id IS NULL
          OR (p_profile_id = 'default' AND ws.local_profile_id IS NULL)
          OR ws.local_profile_id = p_profile_id
      )
      AND (
          p_cursor_updated_at IS NULL
          OR ws.updated_at > p_cursor_updated_at
          OR (ws.updated_at = p_cursor_updated_at AND ws.id > p_cursor_id)
      )
    ORDER BY ws.updated_at ASC, ws.id ASC
    LIMIT p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.get_sessions_excluding_ids(uuid, uuid[], text, timestamptz, uuid, int, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_sessions_excluding_ids(uuid, uuid[], text, timestamptz, uuid, int, timestamptz) TO service_role;
