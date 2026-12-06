-- #552. NULL array = all samples unknown; no data rewrite or historical inference.
ALTER TABLE public.set_telemetry ADD COLUMN IF NOT EXISTS metric_unit_versions smallint[]
  CONSTRAINT set_telemetry_metric_unit_versions_check CHECK (
    cardinality(metric_unit_versions) = sample_count
    AND coalesce(array_ndims(metric_unit_versions), 1) = 1
    AND array_remove(metric_unit_versions, NULL) <@ ARRAY[1,2]::smallint[]
  );
CREATE OR REPLACE VIEW public.rep_telemetry
WITH (security_invoker = true) AS
SELECT s.id, t.set_id, s.timestamp_ms, s.force_n, s.velocity_mps,
       s.position_mm, s.cable, t.user_id, s.metric_unit_version
FROM public.set_telemetry t
CROSS JOIN LATERAL unnest(t.ids, t.timestamp_ms, t.force_n, t.velocity_mps,
                          t.position_mm, t.cable, t.metric_unit_versions)
  AS s(id, timestamp_ms, force_n, velocity_mps, position_mm, cable, metric_unit_version)
UNION ALL
SELECT l.id, l.set_id, l.timestamp_ms, l.force_n, l.velocity_mps,
       l.position_mm, l.cable, l.user_id, NULL::smallint AS metric_unit_version
FROM public.rep_telemetry_legacy l
WHERE NOT EXISTS (
  SELECT 1 FROM public.set_telemetry t2
   WHERE t2.set_id = l.set_id AND t2.user_id = l.user_id
);

COMMENT ON VIEW public.rep_telemetry IS
  'One row per force-curve sample, over set_telemetry plus unfolded legacy rows. security_invoker: inherits the INFERNO read gate. 20260925200000.';

-- The replay page reads this name. It was bound to the renamed table's OID,
-- so it is re-pointed at the view.
CREATE OR REPLACE VIEW public.telemetry_points
WITH (security_invoker = true) AS
SELECT id, set_id, timestamp_ms, force_n, velocity_mps, position_mm, cable,
       user_id, metric_unit_version
FROM public.rep_telemetry;

REVOKE ALL ON public.rep_telemetry FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.rep_telemetry TO authenticated;
GRANT SELECT, INSERT ON public.rep_telemetry TO service_role;

REVOKE ALL ON public.telemetry_points FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.telemetry_points TO authenticated;
GRANT SELECT ON public.telemetry_points TO service_role;

-- ---------------------------------------------------------------------------
-- 4. Single-sample INSERTs through the view
-- ---------------------------------------------------------------------------
-- Keeps the old table's contract for one-row writers: NOT NULL columns, a
-- unique sample id across both stores, and the set's owner. A set that still
-- has legacy rows is folded first, so the new sample does not hide them.
-- Appended samples are not re-sorted; readers order by (timestamp_ms, id).
CREATE OR REPLACE FUNCTION public.rep_telemetry_view_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_id UUID := COALESCE(NEW.id, gen_random_uuid());
  v_rows INTEGER;
BEGIN
  IF NEW.set_id IS NULL OR NEW.user_id IS NULL OR NEW.timestamp_ms IS NULL THEN
    RAISE EXCEPTION 'null value in a NOT NULL column of rep_telemetry (set_id, user_id, timestamp_ms)'
      USING ERRCODE = '23502';
  END IF;

  IF EXISTS (SELECT 1 FROM public.set_telemetry t WHERE t.ids @> ARRAY[v_id])
     OR EXISTS (SELECT 1 FROM public.rep_telemetry_legacy l WHERE l.id = v_id) THEN
    RAISE EXCEPTION 'duplicate key value violates unique constraint "rep_telemetry_pkey"'
      USING ERRCODE = '23505',
            DETAIL = format('Key (id)=(%s) already exists.', v_id);
  END IF;

  INSERT INTO public.set_telemetry
    (set_id, user_id, sample_count, ids, timestamp_ms, force_n, velocity_mps,
     position_mm, cable)
  SELECT l.set_id, l.user_id, count(*)::int,
         array_agg(l.id ORDER BY l.timestamp_ms, l.id),
         array_agg(l.timestamp_ms ORDER BY l.timestamp_ms, l.id),
         array_agg(l.force_n ORDER BY l.timestamp_ms, l.id),
         array_agg(l.velocity_mps ORDER BY l.timestamp_ms, l.id),
         array_agg(l.position_mm ORDER BY l.timestamp_ms, l.id),
         array_agg(l.cable ORDER BY l.timestamp_ms, l.id)
  FROM public.rep_telemetry_legacy l
  WHERE l.set_id = NEW.set_id AND l.user_id = NEW.user_id
  GROUP BY l.set_id, l.user_id
  ON CONFLICT (set_id) DO NOTHING;

  INSERT INTO public.set_telemetry AS t
    (set_id, user_id, sample_count, ids, timestamp_ms, force_n, velocity_mps,
     position_mm, cable, metric_unit_versions)
  VALUES (NEW.set_id, NEW.user_id, 1, ARRAY[v_id], ARRAY[NEW.timestamp_ms],
          ARRAY[NEW.force_n], ARRAY[NEW.velocity_mps], ARRAY[NEW.position_mm],
          ARRAY[NEW.cable],
          -- All-unknown stays NULL (header): no all-NULL array is materialized.
          CASE WHEN NEW.metric_unit_version IS NOT NULL THEN ARRAY[NEW.metric_unit_version] END)
  ON CONFLICT (set_id) DO UPDATE SET
    sample_count = t.sample_count + 1,
    ids = t.ids || EXCLUDED.ids,
    timestamp_ms = t.timestamp_ms || EXCLUDED.timestamp_ms,
    force_n = t.force_n || EXCLUDED.force_n,
    velocity_mps = t.velocity_mps || EXCLUDED.velocity_mps,
    position_mm = t.position_mm || EXCLUDED.position_mm,
    cable = t.cable || EXCLUDED.cable,
    metric_unit_versions = CASE
      WHEN t.metric_unit_versions IS NULL AND EXCLUDED.metric_unit_versions IS NULL THEN NULL
      ELSE COALESCE(t.metric_unit_versions, array_fill(NULL::smallint, ARRAY[t.sample_count]))
           || COALESCE(EXCLUDED.metric_unit_versions, ARRAY[NULL::smallint])
    END,
    updated_at = now()
  WHERE t.user_id = EXCLUDED.user_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    RAISE EXCEPTION 'set % already holds another user''s telemetry', NEW.set_id
      USING ERRCODE = '23505';
  END IF;

  NEW.id := v_id;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.rep_telemetry_view_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS rep_telemetry_view_insert ON public.rep_telemetry;
CREATE TRIGGER rep_telemetry_view_insert
  INSTEAD OF INSERT ON public.rep_telemetry
  FOR EACH ROW EXECUTE FUNCTION public.rep_telemetry_view_insert();

-- telemetry_points used to be a simple, auto-updatable view over the table;
-- over the union view it is not, so it takes the same insert route.
DROP TRIGGER IF EXISTS telemetry_points_view_insert ON public.telemetry_points;
CREATE TRIGGER telemetry_points_view_insert
  INSTEAD OF INSERT ON public.telemetry_points
  FOR EACH ROW EXECUTE FUNCTION public.rep_telemetry_view_insert();

CREATE OR REPLACE FUNCTION private.replace_session_children_v552(
  p_user_id UUID,
  p_session_ids UUID[],
  p_exercises JSONB,
  p_sets JSONB,
  p_rep_summaries JSONB,
  p_rep_telemetry JSONB,
  p_progress JSONB,
  p_parent_write_token UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_exercises INT := 0;
  v_sets INT := 0;
  v_rep_summaries INT := 0;
  v_rep_telemetry INT := 0;
  v_rep_telemetry_preserved INT := 0;
  v_payload_telemetry_ids UUID[];
  v_exercise_progress INT := 0;
  -- Mirrors MAX_TELEMETRY_POINTS in supabase/functions/mobile-sync-push/index.ts.
  c_max_session_telemetry CONSTANT INT := 50000;
  session_key uuid;
BEGIN
  -- Lock the parent before reading the old graph. Recheck the writer identity
  -- under that lock: two requests may have exactly the same client clock.
  FOR session_key IN SELECT DISTINCT unnest(p_session_ids) ORDER BY 1 LOOP
    PERFORM 1 FROM public.workout_sessions w
      WHERE w.id = session_key AND w.user_id = p_user_id
        AND w.child_write_token IS NOT DISTINCT FROM p_parent_write_token
      FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Session parent changed during child replacement' USING ERRCODE = '40001';
    END IF;
  END LOOP;
  CREATE TEMP TABLE IF NOT EXISTS rsc_set_map_552 (
    old_set_id uuid PRIMARY KEY, new_set_id uuid UNIQUE, session_id uuid, has_payload_telemetry boolean
  ) ON COMMIT DROP;
  TRUNCATE pg_temp.rsc_set_map_552;
  -- 0. Stash telemetry that can be re-linked unambiguously (see header).
  --    Must run before step 1, whose CASCADE deletes it. The temp table is
  --    dropped at commit; it is cleared first in case the function is called
  --    more than once in the same transaction.
  IF to_regclass('pg_temp.rsc_telemetry_stash') IS NULL THEN
    CREATE TEMP TABLE rsc_telemetry_stash (
      id UUID,
      set_id UUID,
      session_id UUID,
      user_id UUID,
      timestamp_ms BIGINT,
      force_n NUMERIC,
      velocity_mps NUMERIC,
      position_mm NUMERIC,
      cable TEXT,
      metric_unit_version SMALLINT
    ) ON COMMIT DROP;
  ELSE
    DELETE FROM pg_temp.rsc_telemetry_stash;
  END IF;

  IF p_session_ids IS NOT NULL AND array_length(p_session_ids, 1) IS NOT NULL THEN
    INSERT INTO pg_temp.rsc_set_map_552
    WITH old_sets AS (
      SELECT
        s.id AS set_id,
        e.id AS exercise_row_id,
        e.session_id,
        COALESCE('id:' || NULLIF(btrim(e.exercise_id), ''),
                 'name:' || lower(btrim(e.name))) AS identity,
        e.order_index,
        s.set_number
      FROM public.exercises e
      JOIN public.sets s ON s.exercise_id = e.id
      WHERE e.session_id = ANY(p_session_ids)
        AND e.user_id = p_user_id
    ),
    new_exercises AS (
      SELECT ne.id, ne.session_id, ne.name, ne.exercise_id, ne.order_index
      FROM jsonb_to_recordset(COALESCE(p_exercises, '[]'::jsonb)) AS ne(
        id UUID,
        session_id UUID,
        user_id UUID,
        name TEXT,
        exercise_id TEXT,
        order_index INT
      )
      WHERE ne.session_id = ANY(p_session_ids)
        AND ne.user_id = p_user_id
    ),
    payload_telemetry_sets AS (
      SELECT DISTINCT t.set_id
      FROM jsonb_to_recordset(COALESCE(p_rep_telemetry, '[]'::jsonb)) AS t(set_id UUID)
    ),
    new_sets AS (
      SELECT
        ns.id AS set_id,
        ne.id AS exercise_row_id,
        ne.session_id,
        COALESCE('id:' || NULLIF(btrim(ne.exercise_id), ''),
                 'name:' || lower(btrim(ne.name))) AS identity,
        ne.order_index,
        ns.set_number,
        EXISTS (
          SELECT 1 FROM payload_telemetry_sets pt WHERE pt.set_id = ns.id
        ) AS has_payload_telemetry
      FROM jsonb_to_recordset(COALESCE(p_sets, '[]'::jsonb)) AS ns(
        id UUID,
        exercise_id UUID,
        set_number INT
      )
      JOIN new_exercises ne ON ne.id = ns.exercise_id
    ),
    -- Uniqueness is counted over ALL sets on each side (including new sets
    -- that carry payload telemetry, and sets outside the tier's candidates),
    -- so ambiguity can never be hidden by a filter.
    old_keys AS (
      SELECT o.*,
             count(*) OVER (PARTITION BY o.session_id, o.exercise_row_id, o.set_number) AS id_key_count,
             count(*) OVER (PARTITION BY o.session_id, o.identity, o.order_index, o.set_number) AS legacy_key_count,
             EXISTS (
               SELECT 1 FROM new_exercises ne
               WHERE ne.id = o.exercise_row_id AND ne.session_id = o.session_id
             ) AS exercise_row_kept
      FROM old_sets o
    ),
    new_keys AS (
      SELECT n.*,
             count(*) OVER (PARTITION BY n.session_id, n.exercise_row_id, n.set_number) AS id_key_count,
             count(*) OVER (PARTITION BY n.session_id, n.identity, n.order_index, n.set_number) AS legacy_key_count,
             EXISTS (
               SELECT 1 FROM public.exercises e
               WHERE e.id = n.exercise_row_id AND e.session_id = n.session_id
                 AND e.user_id = p_user_id
             ) AS exercise_row_kept
      FROM new_sets n
    ),
    stable_sets AS (
      SELECT o.set_id AS old_set_id, n.set_id AS new_set_id, n.session_id, n.has_payload_telemetry
      FROM old_keys o JOIN new_keys n USING (session_id, set_id)
    ), positional_sets AS (
      -- Tier 1: stable exercise row id + set_number.
      SELECT o.set_id AS old_set_id, n.set_id AS new_set_id, n.session_id, n.has_payload_telemetry
      FROM old_keys o
      JOIN new_keys n
        ON n.session_id = o.session_id
       AND n.exercise_row_id = o.exercise_row_id
       AND n.set_number = o.set_number
      WHERE o.id_key_count = 1
        AND n.id_key_count = 1
      UNION ALL
      -- Tier 2: legacy fallback, only between exercises whose row id did not
      -- survive on the other side.
      SELECT o.set_id, n.set_id, n.session_id, n.has_payload_telemetry
      FROM old_keys o
      JOIN new_keys n
        ON n.session_id = o.session_id
       AND n.identity = o.identity
       AND n.order_index = o.order_index
       AND n.set_number = o.set_number
      WHERE NOT o.exercise_row_kept
        AND NOT n.exercise_row_kept
        AND o.legacy_key_count = 1
        AND n.legacy_key_count = 1
    )
    SELECT * FROM stable_sets
    UNION ALL
    SELECT p.* FROM positional_sets p WHERE NOT EXISTS (
      SELECT FROM stable_sets s WHERE s.old_set_id=p.old_set_id OR s.new_set_id=p.new_set_id
    );

    INSERT INTO pg_temp.rsc_telemetry_stash
      (id, set_id, session_id, user_id, timestamp_ms, force_n, velocity_mps, position_mm, cable, metric_unit_version)
    -- Stored samples of the old sets: per-set storage, plus the legacy rows of
    -- a set the backfill has not folded yet (20260925200000). Joined per set
    -- so only the affected sets are unpacked.
    SELECT s.id, m.new_set_id, m.session_id, t.user_id, s.timestamp_ms,
           s.force_n, s.velocity_mps, s.position_mm, s.cable, s.metric_unit_version
    FROM pg_temp.rsc_set_map_552 m
    JOIN public.set_telemetry t
      ON t.set_id = m.old_set_id AND t.user_id = p_user_id
    CROSS JOIN LATERAL unnest(t.ids, t.timestamp_ms, t.force_n,
                              t.velocity_mps, t.position_mm, t.cable, t.metric_unit_versions)
      AS s(id, timestamp_ms, force_n, velocity_mps, position_mm, cable, metric_unit_version)
    WHERE NOT m.has_payload_telemetry
    UNION ALL
    SELECT l.id, m.new_set_id, m.session_id, l.user_id, l.timestamp_ms,
           l.force_n, l.velocity_mps, l.position_mm, l.cable, NULL::smallint
    FROM pg_temp.rsc_set_map_552 m
    JOIN public.rep_telemetry_legacy l
      ON l.set_id = m.old_set_id AND l.user_id = p_user_id
    WHERE NOT m.has_payload_telemetry AND NOT EXISTS (
      SELECT 1 FROM public.set_telemetry t2
   WHERE t2.set_id = l.set_id AND t2.user_id = l.user_id
    );

    -- Across regenerated child IDs, use a logical position only when unique on
    -- BOTH sides of an unambiguous set match. A stable child ID takes precedence.
    IF EXISTS (SELECT FROM jsonb_array_elements(p_rep_summaries) j WHERE j->>'metric_unit_version' IS NULL) THEN
      WITH incoming AS (
        SELECT j, x.*, count(*) OVER (PARTITION BY x.set_id, x.rep_number) AS n_match
        FROM jsonb_array_elements(p_rep_summaries) j
        CROSS JOIN LATERAL jsonb_to_record(j) AS x(id uuid, set_id uuid, rep_number int)
      ), stored AS (
        SELECT x.id, m.new_set_id, x.rep_number,
          count(*) OVER (PARTITION BY x.set_id, x.rep_number) AS n_match,
          CASE WHEN x.metric_unit_version IS NOT NULL THEN jsonb_build_object(
            'metric_unit_version', x.metric_unit_version,
            'mean_velocity_mps', x.mean_velocity_mps, 'peak_velocity_mps', x.peak_velocity_mps,
            'mean_force_n', x.mean_force_n, 'peak_force_n', x.peak_force_n,
            'left_force_avg', x.left_force_avg, 'right_force_avg', x.right_force_avg, 'rom_mm', x.rom_mm
          ) END AS metric_pair,
          CASE WHEN x.metric_unit_version IS NOT NULL AND x.power_method <> 'LEGACY_UNKNOWN_V0'
            THEN jsonb_build_object('power_method', x.power_method, 'power_watts', x.power_watts,
                                    'peak_power_watts', x.peak_power_watts) END AS known_power
        FROM pg_temp.rsc_set_map_552 m JOIN public.rep_summaries x ON x.set_id = m.old_set_id
        WHERE x.user_id = p_user_id
      ), fallback AS (
        SELECT s.* FROM stored s WHERE s.n_match = 1 AND s.metric_pair IS NOT NULL
          AND NOT EXISTS (SELECT FROM incoming i WHERE i.id = s.id)
      )
      SELECT jsonb_agg(CASE WHEN n.j->>'metric_unit_version' IS NULL
          THEN n.j || coalesce(exact.metric_pair, f.metric_pair, '{}'::jsonb)
                   || CASE WHEN coalesce(n.j->>'power_method', 'LEGACY_UNKNOWN_V0') = 'LEGACY_UNKNOWN_V0'
                      THEN coalesce(exact.known_power, f.known_power, '{}'::jsonb) ELSE '{}'::jsonb END
          ELSE n.j END)
        INTO p_rep_summaries
      FROM incoming n
      LEFT JOIN stored exact ON exact.new_set_id = n.set_id AND exact.id = n.id
      LEFT JOIN fallback f ON exact.id IS NULL AND f.new_set_id = n.set_id
        AND n.n_match = 1 AND f.rep_number = n.rep_number;
    END IF;
    IF EXISTS (SELECT FROM jsonb_array_elements(p_rep_telemetry) j WHERE j->>'metric_unit_version' IS NULL) THEN
      WITH incoming AS (
        SELECT j, x.*, count(*) OVER (PARTITION BY x.set_id, x.timestamp_ms, x.cable) AS n_match
        FROM jsonb_array_elements(p_rep_telemetry) j
        CROSS JOIN LATERAL jsonb_to_record(j) AS x(id uuid, set_id uuid, timestamp_ms bigint, cable text)
      ), stored AS (
        SELECT x.id, m.new_set_id, x.timestamp_ms, x.cable,
          count(*) OVER (PARTITION BY x.set_id, x.timestamp_ms, x.cable) AS n_match,
          CASE WHEN x.metric_unit_version IS NOT NULL THEN jsonb_build_object(
            'metric_unit_version', x.metric_unit_version, 'force_n', x.force_n,
            'velocity_mps', x.velocity_mps, 'position_mm', x.position_mm
          ) END AS metric_pair
        FROM pg_temp.rsc_set_map_552 m JOIN public.rep_telemetry x ON x.set_id = m.old_set_id
        WHERE x.user_id = p_user_id
      ), fallback AS (
        SELECT s.* FROM stored s WHERE s.n_match = 1 AND s.metric_pair IS NOT NULL
          AND NOT EXISTS (SELECT FROM incoming i WHERE i.id = s.id)
      )
      SELECT jsonb_agg(CASE WHEN n.j->>'metric_unit_version' IS NULL
          THEN n.j || coalesce(exact.metric_pair, f.metric_pair, '{}'::jsonb) ELSE n.j END)
        INTO p_rep_telemetry
      FROM incoming n
      LEFT JOIN stored exact ON exact.new_set_id = n.set_id AND exact.id = n.id
      LEFT JOIN fallback f ON exact.id IS NULL AND f.new_set_id = n.set_id AND n.n_match = 1
        AND f.timestamp_ms = n.timestamp_ms AND f.cable IS NOT DISTINCT FROM n.cable;
    END IF;

    -- Per-session bound (see header): stash + payload telemetry for the
    -- session must not exceed c_max_session_telemetry, else delete as before.
    DELETE FROM pg_temp.rsc_telemetry_stash st
    USING (
      SELECT k.session_id
      FROM pg_temp.rsc_telemetry_stash k
      GROUP BY k.session_id
      HAVING count(*) + (
        SELECT count(*)
        FROM jsonb_to_recordset(COALESCE(p_rep_telemetry, '[]'::jsonb)) AS t(set_id UUID)
        JOIN jsonb_to_recordset(COALESCE(p_sets, '[]'::jsonb)) AS ns(id UUID, exercise_id UUID)
          ON ns.id = t.set_id
        JOIN jsonb_to_recordset(COALESCE(p_exercises, '[]'::jsonb)) AS ne(id UUID, session_id UUID)
          ON ne.id = ns.exercise_id
        WHERE ne.session_id = k.session_id
      ) > c_max_session_telemetry
    ) over_cap
    WHERE st.session_id = over_cap.session_id;
  END IF;

  -- 1. Clear existing exercises for the affected sessions. ON DELETE CASCADE
  --    removes their sets, rep_summaries and rep_telemetry. Scoped by user_id
  --    as defence-in-depth even though this runs as service_role.
  IF p_session_ids IS NOT NULL AND array_length(p_session_ids, 1) IS NOT NULL THEN
    DELETE FROM public.exercises
    WHERE session_id = ANY(p_session_ids)
      AND user_id = p_user_id;
  END IF;

  -- 2. Re-insert exercises. cable_count (PR 28): absent/null -> NULL
  --    (unknown); the column CHECK rejects anything but 1 or 2.
  IF p_exercises IS NOT NULL AND jsonb_array_length(p_exercises) > 0 THEN
    INSERT INTO public.exercises
      (id, session_id, user_id, name, exercise_id, muscle_group, order_index,
       cable_count)
    SELECT id, session_id, user_id, name, exercise_id, muscle_group, order_index,
           cable_count
    FROM jsonb_to_recordset(p_exercises) AS x(
      id UUID,
      session_id UUID,
      user_id UUID,
      name TEXT,
      exercise_id TEXT,
      muscle_group TEXT,
      order_index INT,
      cable_count SMALLINT
    )
    ON CONFLICT (id) DO UPDATE SET
      session_id = EXCLUDED.session_id,
      user_id = EXCLUDED.user_id,
      name = EXCLUDED.name,
      exercise_id = EXCLUDED.exercise_id,
      muscle_group = EXCLUDED.muscle_group,
      order_index = EXCLUDED.order_index,
      cable_count = EXCLUDED.cable_count;
    GET DIAGNOSTICS v_exercises = ROW_COUNT;
  END IF;

  -- 3. Re-insert sets.
  IF p_sets IS NOT NULL AND jsonb_array_length(p_sets) > 0 THEN
    INSERT INTO public.sets
      (id, exercise_id, user_id, set_number, target_reps, actual_reps,
       weight_kg, rpe, is_pr, notes, workout_mode)
    SELECT id, exercise_id, user_id, set_number, target_reps, actual_reps,
           weight_kg, rpe, is_pr, notes, workout_mode
    FROM jsonb_to_recordset(p_sets) AS x(
      id UUID,
      exercise_id UUID,
      user_id UUID,
      set_number INT,
      target_reps INT,
      actual_reps INT,
      weight_kg NUMERIC,
      rpe NUMERIC,
      is_pr BOOLEAN,
      notes TEXT,
      workout_mode TEXT
    )
    ON CONFLICT (id) DO UPDATE SET
      exercise_id = EXCLUDED.exercise_id,
      user_id = EXCLUDED.user_id,
      set_number = EXCLUDED.set_number,
      target_reps = EXCLUDED.target_reps,
      actual_reps = EXCLUDED.actual_reps,
      weight_kg = EXCLUDED.weight_kg,
      rpe = EXCLUDED.rpe,
      is_pr = EXCLUDED.is_pr,
      notes = EXCLUDED.notes,
      workout_mode = EXCLUDED.workout_mode;
    GET DIAGNOSTICS v_sets = ROW_COUNT;
  END IF;

  -- 4. Re-insert rep_summaries.
  IF p_rep_summaries IS NOT NULL AND jsonb_array_length(p_rep_summaries) > 0 THEN
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_rep_summaries) AS r
      WHERE r->>'power_method' = 'UNAVAILABLE'
        AND (r->>'power_watts' IS NOT NULL OR r->>'peak_power_watts' IS NOT NULL)
    ) THEN
      RAISE EXCEPTION 'UNAVAILABLE requires null watt values' USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.rep_summaries
      (id, set_id, user_id, rep_number, mean_velocity_mps, peak_velocity_mps,
       mean_force_n, peak_force_n, power_watts, peak_power_watts, power_method, rom_mm, tut_ms, left_force_avg,
       right_force_avg, asymmetry_pct, vbt_zone, metric_unit_version)
    SELECT id, set_id, user_id, rep_number, mean_velocity_mps, peak_velocity_mps,
           mean_force_n, peak_force_n,
           CASE WHEN power_method = 'PAIRED_CABLE_WORK_V1' THEN power_watts ELSE NULL END,
           CASE WHEN power_method = 'PAIRED_CABLE_WORK_V1' THEN peak_power_watts ELSE NULL END,
           COALESCE(power_method, 'LEGACY_UNKNOWN_V0'), rom_mm, tut_ms, left_force_avg,
           right_force_avg, asymmetry_pct, vbt_zone, metric_unit_version
    FROM jsonb_to_recordset(p_rep_summaries) AS x(
      id UUID,
      set_id UUID,
      user_id UUID,
      rep_number INT,
      mean_velocity_mps NUMERIC,
      peak_velocity_mps NUMERIC,
      mean_force_n NUMERIC,
      peak_force_n NUMERIC,
      power_watts NUMERIC,
      peak_power_watts NUMERIC,
      power_method TEXT,
      rom_mm NUMERIC,
      tut_ms INT,
      left_force_avg NUMERIC,
      right_force_avg NUMERIC,
      asymmetry_pct NUMERIC,
      vbt_zone TEXT,
      metric_unit_version SMALLINT
    )
    ON CONFLICT (id) DO UPDATE SET
      set_id = EXCLUDED.set_id,
      user_id = EXCLUDED.user_id,
      rep_number = EXCLUDED.rep_number,
      mean_velocity_mps = EXCLUDED.mean_velocity_mps,
      peak_velocity_mps = EXCLUDED.peak_velocity_mps,
      mean_force_n = EXCLUDED.mean_force_n,
      peak_force_n = EXCLUDED.peak_force_n,
      power_watts = EXCLUDED.power_watts,
      peak_power_watts = EXCLUDED.peak_power_watts,
      power_method = EXCLUDED.power_method,
      rom_mm = EXCLUDED.rom_mm,
      tut_ms = EXCLUDED.tut_ms,
      left_force_avg = EXCLUDED.left_force_avg,
      right_force_avg = EXCLUDED.right_force_avg,
      asymmetry_pct = EXCLUDED.asymmetry_pct,
      vbt_zone = EXCLUDED.vbt_zone,
      metric_unit_version = EXCLUDED.metric_unit_version;
    GET DIAGNOSTICS v_rep_summaries = ROW_COUNT;
  END IF;

  -- 5 + 6. Write telemetry in per-set form (set_telemetry, 20260925200000).
  --    The per-sample semantics are unchanged: payload samples upsert by id
  --    (an id stored for another set moves to this one), and the stashed
  --    samples re-link without overwriting a payload sample. A duplicate id
  --    inside the payload is refused, as the old ON CONFLICT DO UPDATE refused
  --    to touch one row twice.
  IF to_regclass('pg_temp.rsc_telemetry_write') IS NULL THEN
    CREATE TEMP TABLE rsc_telemetry_write (
      id UUID PRIMARY KEY,
      set_id UUID NOT NULL,
      user_id UUID NOT NULL,
      timestamp_ms BIGINT NOT NULL,
      force_n NUMERIC,
      velocity_mps NUMERIC,
      position_mm NUMERIC,
      cable TEXT,
      metric_unit_version SMALLINT,
      from_payload BOOLEAN NOT NULL
    ) ON COMMIT DROP;
  ELSE
    DELETE FROM pg_temp.rsc_telemetry_write;
  END IF;

  IF p_rep_telemetry IS NOT NULL AND jsonb_array_length(p_rep_telemetry) > 0 THEN
    INSERT INTO pg_temp.rsc_telemetry_write
      (id, set_id, user_id, timestamp_ms, force_n, velocity_mps, position_mm,
       cable, metric_unit_version, from_payload)
    SELECT id, set_id, user_id, timestamp_ms, force_n, velocity_mps,
           position_mm, cable, metric_unit_version, TRUE
    FROM jsonb_to_recordset(p_rep_telemetry) AS x(
      id UUID,
      set_id UUID,
      user_id UUID,
      timestamp_ms BIGINT,
      force_n NUMERIC,
      velocity_mps NUMERIC,
      position_mm NUMERIC,
      cable TEXT,
      metric_unit_version SMALLINT
    );
    GET DIAGNOSTICS v_rep_telemetry = ROW_COUNT;

    -- An id already stored for another set moves here.
    SELECT array_agg(w.id) INTO v_payload_telemetry_ids
    FROM pg_temp.rsc_telemetry_write w
    WHERE w.from_payload;

    UPDATE public.set_telemetry t
       SET (sample_count, ids, timestamp_ms, force_n, velocity_mps,
            position_mm, cable, metric_unit_versions, updated_at) = (
         SELECT count(*)::int,
                COALESCE(array_agg(s.id ORDER BY s.ord), '{}'),
                COALESCE(array_agg(s.timestamp_ms ORDER BY s.ord), '{}'),
                COALESCE(array_agg(s.force_n ORDER BY s.ord), '{}'),
                COALESCE(array_agg(s.velocity_mps ORDER BY s.ord), '{}'),
                COALESCE(array_agg(s.position_mm ORDER BY s.ord), '{}'),
                COALESCE(array_agg(s.cable ORDER BY s.ord), '{}'),
                CASE WHEN bool_or(s.metric_unit_version IS NOT NULL)
                     THEN array_agg(s.metric_unit_version ORDER BY s.ord) END,
                now()
         FROM unnest(t.ids, t.timestamp_ms, t.force_n, t.velocity_mps,
                     t.position_mm, t.cable, t.metric_unit_versions) WITH ORDINALITY
           AS s(id, timestamp_ms, force_n, velocity_mps, position_mm, cable, metric_unit_version, ord)
         WHERE NOT (s.id = ANY(v_payload_telemetry_ids))
       )
     WHERE t.ids && v_payload_telemetry_ids;
    DELETE FROM public.set_telemetry t
     WHERE t.sample_count = 0;
    DELETE FROM public.rep_telemetry_legacy l
     WHERE l.id = ANY(v_payload_telemetry_ids);
  END IF;

  INSERT INTO pg_temp.rsc_telemetry_write
    (id, set_id, user_id, timestamp_ms, force_n, velocity_mps, position_mm,
     cable, metric_unit_version, from_payload)
  SELECT id, set_id, user_id, timestamp_ms, force_n, velocity_mps,
         position_mm, cable, metric_unit_version, FALSE
  FROM pg_temp.rsc_telemetry_stash
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_rep_telemetry_preserved = ROW_COUNT;

  -- A target set that already holds samples (payload telemetry for a set
  -- outside this push's sessions) keeps them, including legacy rows the
  -- backfill has not folded yet. Payload ids were removed from those rows
  -- above, so nothing here can shadow a payload sample.
  INSERT INTO pg_temp.rsc_telemetry_write
    (id, set_id, user_id, timestamp_ms, force_n, velocity_mps, position_mm,
     cable, metric_unit_version, from_payload)
  SELECT s.id, t.set_id, t.user_id, s.timestamp_ms, s.force_n, s.velocity_mps,
         s.position_mm, s.cable, s.metric_unit_version, FALSE
  FROM public.set_telemetry t
  CROSS JOIN LATERAL unnest(t.ids, t.timestamp_ms, t.force_n, t.velocity_mps,
                            t.position_mm, t.cable, t.metric_unit_versions)
    AS s(id, timestamp_ms, force_n, velocity_mps, position_mm, cable, metric_unit_version)
  WHERE t.set_id IN (SELECT DISTINCT w.set_id FROM pg_temp.rsc_telemetry_write w)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO pg_temp.rsc_telemetry_write
    (id, set_id, user_id, timestamp_ms, force_n, velocity_mps, position_mm,
     cable, metric_unit_version, from_payload)
  SELECT l.id, l.set_id, l.user_id, l.timestamp_ms, l.force_n, l.velocity_mps,
         l.position_mm, l.cable, NULL::smallint, FALSE
  FROM public.rep_telemetry_legacy l
  WHERE EXISTS (
      SELECT 1 FROM pg_temp.rsc_telemetry_write w
       WHERE w.set_id = l.set_id AND w.user_id = l.user_id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.set_telemetry t
       WHERE t.set_id = l.set_id AND t.user_id = l.user_id
    )
  ON CONFLICT (id) DO NOTHING;

  DELETE FROM public.set_telemetry t
   WHERE t.set_id IN (SELECT DISTINCT w.set_id FROM pg_temp.rsc_telemetry_write w);

  -- One row per set, samples in (timestamp_ms, id) order. Two owners for one
  -- set collide on the primary key, which rolls the whole call back.
  INSERT INTO public.set_telemetry
    (set_id, user_id, sample_count, ids, timestamp_ms, force_n, velocity_mps,
     position_mm, cable, metric_unit_versions)
  SELECT w.set_id, w.user_id, count(*)::int,
         array_agg(w.id ORDER BY w.timestamp_ms, w.id),
         array_agg(w.timestamp_ms ORDER BY w.timestamp_ms, w.id),
         array_agg(w.force_n ORDER BY w.timestamp_ms, w.id),
         array_agg(w.velocity_mps ORDER BY w.timestamp_ms, w.id),
         array_agg(w.position_mm ORDER BY w.timestamp_ms, w.id),
         array_agg(w.cable ORDER BY w.timestamp_ms, w.id),
         CASE WHEN bool_or(w.metric_unit_version IS NOT NULL)
              THEN array_agg(w.metric_unit_version ORDER BY w.timestamp_ms, w.id) END
  FROM pg_temp.rsc_telemetry_write w
  GROUP BY w.set_id, w.user_id;

  -- 7. Refresh exercise_progress for the affected sessions (F-069). Only when
  --    the caller passes p_progress: NULL (today's 6-argument call) leaves
  --    exercise_progress untouched. An empty array clears the sessions' rows
  --    (for example a re-push that removed every exercise). Omitted/NULL
  --    defaulted columns get their column default, as a PostgREST insert that
  --    omits the key would.
  IF p_progress IS NOT NULL
     AND p_session_ids IS NOT NULL
     AND array_length(p_session_ids, 1) IS NOT NULL THEN
    DELETE FROM public.exercise_progress
    WHERE session_id = ANY(p_session_ids)
      AND user_id = p_user_id;

    INSERT INTO public.exercise_progress
      (user_id, local_profile_id, exercise_name, exercise_id, session_id,
       recorded_at, max_weight_kg, total_volume_kg, estimated_1rm_kg,
       velocity_estimated_1rm_kg, max_reps, set_count)
    SELECT p_user_id, x.local_profile_id, x.exercise_name, x.exercise_id,
           x.session_id, COALESCE(x.recorded_at, now()),
           COALESCE(x.max_weight_kg, 0), COALESCE(x.total_volume_kg, 0),
           COALESCE(x.estimated_1rm_kg, 0), x.velocity_estimated_1rm_kg,
           COALESCE(x.max_reps, 0), COALESCE(x.set_count, 0)
    FROM jsonb_to_recordset(p_progress) AS x(
      user_id UUID,
      local_profile_id TEXT,
      exercise_name TEXT,
      exercise_id TEXT,
      session_id UUID,
      recorded_at TIMESTAMPTZ,
      max_weight_kg NUMERIC,
      total_volume_kg NUMERIC,
      estimated_1rm_kg NUMERIC,
      velocity_estimated_1rm_kg NUMERIC,
      max_reps INT,
      set_count INT
    )
    WHERE x.session_id = ANY(p_session_ids)
      AND x.user_id = p_user_id;
    GET DIAGNOSTICS v_exercise_progress = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'exercises', v_exercises,
    'sets', v_sets,
    'rep_summaries', v_rep_summaries,
    'rep_telemetry', v_rep_telemetry,
    'rep_telemetry_preserved', v_rep_telemetry_preserved,
    'exercise_progress', v_exercise_progress
  );
END;
$$;


REVOKE ALL ON FUNCTION private.replace_session_children_v552(uuid, uuid[], jsonb, jsonb, jsonb, jsonb, jsonb, uuid) FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.replace_session_children(
  p_user_id UUID,
  p_session_ids UUID[],
  p_exercises JSONB,
  p_sets JSONB,
  p_rep_summaries JSONB,
  p_rep_telemetry JSONB,
  p_progress JSONB DEFAULT NULL
)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.replace_session_children_v552(p_user_id, p_session_ids, p_exercises, p_sets, p_rep_summaries, p_rep_telemetry, p_progress, NULL);
$$;
CREATE OR REPLACE FUNCTION public.replace_session_children_checked(
  p_user_id UUID,
  p_session_ids UUID[],
  p_exercises JSONB,
  p_sets JSONB,
  p_rep_summaries JSONB,
  p_rep_telemetry JSONB,
  p_progress JSONB,
  p_completions JSONB,
  p_parent_write_token UUID
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_result jsonb;
BEGIN
  IF p_parent_write_token IS NULL THEN RAISE EXCEPTION 'missing parent write token'; END IF;
  v_result := private.replace_session_children_v552(p_user_id, p_session_ids, p_exercises, p_sets, p_rep_summaries, p_rep_telemetry, p_progress, p_parent_write_token);
  -- The private writer holds the parent locks; a stale candidate must roll
  -- back the entire replacement, as in replace_session_children_with_completion.
  IF EXISTS (
    SELECT FROM pg_catalog.jsonb_to_recordset(p_completions) AS c(id uuid, client_updated_at timestamptz)
    WHERE NOT EXISTS (SELECT FROM public.workout_sessions w
      WHERE w.id=c.id AND w.user_id=p_user_id AND w.id=ANY(p_session_ids)
        AND w.client_updated_at=c.client_updated_at)
  ) THEN RAISE EXCEPTION 'Workout completion parent changed during sync' USING ERRCODE = '40001'; END IF;
  UPDATE public.workout_sessions w
    SET completed_at = c.completed_at
  FROM pg_catalog.jsonb_to_recordset(p_completions) AS c(id uuid, completed_at timestamptz, client_updated_at timestamptz)
  WHERE w.id = c.id AND w.user_id = p_user_id AND w.id = ANY(p_session_ids)
    AND w.client_updated_at = c.client_updated_at AND w.completed_at IS NULL AND c.completed_at >= w.started_at
    AND EXISTS (
      SELECT 1 FROM public.exercises e JOIN public.sets s ON s.exercise_id = e.id
      WHERE e.session_id = w.id AND e.user_id = p_user_id AND s.user_id = p_user_id
    );

  RETURN v_result;
END
$$;
REVOKE ALL ON FUNCTION public.replace_session_children(uuid, uuid[], jsonb, jsonb, jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_session_children(uuid, uuid[], jsonb, jsonb, jsonb, jsonb, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.replace_session_children_checked(uuid, uuid[], jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_session_children_checked(uuid, uuid[], jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, uuid) TO service_role;

-- Keep the original bounded, set-keyset GDPR export. Serialize the view row
-- itself so the marker travels with its sample, including unfolded legacy rows.
CREATE OR REPLACE FUNCTION public.export_rep_telemetry_page(
  p_user_id UUID, p_after_set_id UUID DEFAULT NULL, p_target_rows INTEGER DEFAULT 1000
) RETURNS JSONB LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH candidate AS (
    SELECT t.set_id, t.sample_count::bigint AS n FROM public.set_telemetry t
     WHERE t.user_id = p_user_id AND (p_after_set_id IS NULL OR t.set_id > p_after_set_id)
    UNION ALL
    SELECT l.set_id, count(*) FROM public.rep_telemetry_legacy l
     WHERE l.user_id = p_user_id AND (p_after_set_id IS NULL OR l.set_id > p_after_set_id)
       AND NOT EXISTS (SELECT FROM public.set_telemetry t WHERE t.set_id = l.set_id AND t.user_id = l.user_id)
     GROUP BY l.set_id
  ), next_sets AS (
    SELECT set_id, sum(n) AS n FROM candidate GROUP BY set_id ORDER BY set_id
    LIMIT GREATEST(COALESCE(p_target_rows, 1000), 1)
  ), page AS (
    SELECT set_id, sum(n) OVER (ORDER BY set_id ROWS UNBOUNDED PRECEDING) - n AS before
      FROM next_sets
  )
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.set_id, r.timestamp_ms, r.id), '[]'::jsonb)
    FROM public.rep_telemetry r
   WHERE r.user_id = p_user_id AND r.set_id IN (
     SELECT set_id FROM page WHERE before < GREATEST(COALESCE(p_target_rows, 1000), 1)
   );
$$;
REVOKE ALL ON FUNCTION public.export_rep_telemetry_page(UUID, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.export_rep_telemetry_page(UUID, UUID, INTEGER) TO service_role;

NOTIFY pgrst, 'reload schema';
