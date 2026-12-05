\set ON_ERROR_STOP on
-- Run only on a disposable database after the existing child-storage migrations
-- and issue 552 migrations. A tagged payload must survive the real RPC.
BEGIN;
INSERT INTO auth.users(id) VALUES ('10000000-0000-4000-8000-000000000052');
INSERT INTO public.workout_sessions(id,user_id) VALUES ('20000000-0000-4000-8000-000000000052','10000000-0000-4000-8000-000000000052');
SELECT public.replace_session_children(
  '10000000-0000-4000-8000-000000000052',
  ARRAY['20000000-0000-4000-8000-000000000052'::uuid],
  '[{"id":"30000000-0000-4000-8000-000000000052","session_id":"20000000-0000-4000-8000-000000000052","user_id":"10000000-0000-4000-8000-000000000052","name":"Row","order_index":1}]',
  '[{"id":"40000000-0000-4000-8000-000000000052","exercise_id":"30000000-0000-4000-8000-000000000052","user_id":"10000000-0000-4000-8000-000000000052","set_number":1}]',
  '[{"id":"50000000-0000-4000-8000-000000000052","set_id":"40000000-0000-4000-8000-000000000052","user_id":"10000000-0000-4000-8000-000000000052","rep_number":1,"mean_velocity_mps":0.2,"metric_unit_version":2}]',
  '[{"id":"60000000-0000-4000-8000-000000000052","set_id":"40000000-0000-4000-8000-000000000052","user_id":"10000000-0000-4000-8000-000000000052","timestamp_ms":1,"velocity_mps":0.3,"metric_unit_version":2}]'
);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.rep_summaries WHERE id='50000000-0000-4000-8000-000000000052' AND metric_unit_version=2 AND mean_velocity_mps=0.2) THEN
    RAISE EXCEPTION 'rep marker or metric not persisted';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.rep_telemetry WHERE id='60000000-0000-4000-8000-000000000052' AND metric_unit_version=2 AND velocity_mps=0.3) THEN
    RAISE EXCEPTION 'telemetry marker or metric not persisted/read';
  END IF;
END $$;
ROLLBACK;
