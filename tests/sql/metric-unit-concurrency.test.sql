\set ON_ERROR_STOP on
-- Disposable local PostgreSQL only (dblink opens a second actual backend).
CREATE EXTENSION IF NOT EXISTS dblink;
INSERT INTO auth.users VALUES ('10000000-0000-4000-8000-000000000055');
SELECT * FROM public.upsert_workout_session_lww('[{"id":"20000000-0000-4000-8000-000000000055","user_id":"10000000-0000-4000-8000-000000000055","child_write_token":"90000000-0000-4000-8000-000000000001","client_updated_at":"2026-01-02"}]');
INSERT INTO public.exercises (id, session_id, user_id, name, order_index) VALUES
 ('30000000-0000-4000-8000-000000000055','20000000-0000-4000-8000-000000000055','10000000-0000-4000-8000-000000000055','winner',1);
SELECT dblink_connect('loser', format('port=%L dbname=%L application_name=metric_552_loser', current_setting('port'), current_database()));
BEGIN;
-- Both parents have the SAME device timestamp. Hold the winning write open.
SELECT * FROM public.upsert_workout_session_lww('[{"id":"20000000-0000-4000-8000-000000000055","user_id":"10000000-0000-4000-8000-000000000055","child_write_token":"90000000-0000-4000-8000-000000000002","client_updated_at":"2026-01-02"}]');
SELECT dblink_send_query('loser', $$SELECT public.replace_session_children_checked(
 '10000000-0000-4000-8000-000000000055', ARRAY['20000000-0000-4000-8000-000000000055'::uuid],
 '[]','[]','[]','[]','[]','[]','90000000-0000-4000-8000-000000000001')$$);
DO $$ DECLARE cutoff timestamptz := clock_timestamp() + interval '5 seconds'; BEGIN
  LOOP
    PERFORM pg_stat_clear_snapshot();
    EXIT WHEN EXISTS (SELECT FROM pg_stat_activity WHERE application_name='metric_552_loser' AND pg_backend_pid()=ANY(pg_blocking_pids(pid)));
    IF clock_timestamp() > cutoff THEN RAISE EXCEPTION 'no parent row lock wait observed'; END IF;
    PERFORM pg_sleep(0.01);
  END LOOP;
END $$;
COMMIT;
DO $$ BEGIN
  BEGIN
    PERFORM * FROM dblink_get_result('loser') AS t(result jsonb);
    RAISE EXCEPTION 'stale graph applied';
  EXCEPTION WHEN serialization_failure THEN NULL;
  END;
  ASSERT EXISTS (SELECT FROM public.exercises WHERE name='winner' AND id='30000000-0000-4000-8000-000000000055');
END $$;
SELECT dblink_disconnect('loser');
DELETE FROM public.workout_sessions WHERE id='20000000-0000-4000-8000-000000000055';
DELETE FROM auth.users WHERE id='10000000-0000-4000-8000-000000000055';
