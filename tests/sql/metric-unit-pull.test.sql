\set ON_ERROR_STOP on
-- Run after the metric-unit migration in an isolated database.
DO $$
DECLARE result_type text;
BEGIN
  SELECT pg_get_function_result('public.get_sessions_excluding_ids(uuid,uuid[],text,timestamptz,uuid,integer,timestamptz)'::regprocedure)
    INTO result_type;
  IF result_type NOT LIKE '%metric_unit_version smallint%' THEN
    RAISE EXCEPTION 'session pull RPC does not return metric_unit_version: %', result_type;
  END IF;
END $$;

BEGIN;
INSERT INTO auth.users(id) VALUES ('10000000-0000-4000-8000-000000000001');
SELECT * FROM public.upsert_workout_session_lww('[{"id":"20000000-0000-4000-8000-000000000001","user_id":"10000000-0000-4000-8000-000000000001","client_updated_at":"2026-01-02T00:00:00Z","metric_unit_version":2,"avg_velocity_mps":0.1}]');
DO $$
DECLARE pulled record;
BEGIN
  SELECT * INTO STRICT pulled FROM public.get_sessions_excluding_ids('10000000-0000-4000-8000-000000000001');
  IF pulled.metric_unit_version IS DISTINCT FROM 2 OR pulled.avg_velocity_mps IS NULL OR abs(pulled.avg_velocity_mps - 0.1) > 0.00001 THEN
    RAISE EXCEPTION 'pull changed marker or value: %', row_to_json(pulled);
  END IF;
  PERFORM public.upsert_workout_session_lww('[{"id":"20000000-0000-4000-8000-000000000001","user_id":"10000000-0000-4000-8000-000000000001","client_updated_at":"2026-01-03T00:00:00Z","name":"old mobile edit","avg_velocity_mps":0.8}]');
  ASSERT (SELECT name = 'old mobile edit' FROM workout_sessions WHERE id = pulled.id), 'legacy edit rejected';
  PERFORM public.upsert_workout_session_lww('[{"id":"20000000-0000-4000-8000-000000000001","user_id":"10000000-0000-4000-8000-000000000001","client_updated_at":"2026-01-01T00:00:00Z","metric_unit_version":1,"avg_velocity_mps":0.8}]');
  SELECT * INTO STRICT pulled FROM public.get_sessions_excluding_ids('10000000-0000-4000-8000-000000000001');
  IF pulled.metric_unit_version IS DISTINCT FROM 2 OR pulled.avg_velocity_mps IS NULL OR abs(pulled.avg_velocity_mps - 0.1) > 0.00001 THEN
    RAISE EXCEPTION 'stale retry or rejected update changed row: %', row_to_json(pulled);
  END IF;
  -- Flag-off PostgREST upsert uses ON CONFLICT directly. A pre-marker writer
  -- omits the marker and token from the SET list; repeat after the token clears.
  UPDATE public.workout_sessions SET child_write_token=gen_random_uuid() WHERE id=pulled.id;
  FOR i IN 1..2 LOOP
    INSERT INTO public.workout_sessions (id,user_id,client_updated_at,avg_velocity_mps,name)
      VALUES (pulled.id,pulled.user_id,now(),999,'direct edit')
      ON CONFLICT (id) DO UPDATE SET client_updated_at=excluded.client_updated_at,
        avg_velocity_mps=excluded.avg_velocity_mps,name=excluded.name;
    ASSERT EXISTS (SELECT FROM public.workout_sessions WHERE id=pulled.id AND child_write_token IS NULL
      AND metric_unit_version=2 AND avg_velocity_mps=0.1::real AND name='direct edit');
  END LOOP;
  BEGIN
    UPDATE public.workout_sessions SET metric_unit_version=3 WHERE id=pulled.id;
    RAISE EXCEPTION 'invalid session marker accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;
ROLLBACK;
