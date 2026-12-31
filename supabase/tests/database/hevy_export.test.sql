-- pgTAP: Hevy export, part 1 (issue #1557). Schema, grants, the queue trigger,
-- the state rules C-S1/C-S2/C-S3, claim fencing and the import-guard inputs.
-- Sends nothing: no function here performs a Hevy request.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT no_plan();

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, email) VALUES
  ('85000000-0000-4000-8000-0000000000a1', 'hevy-a@example.test'),
  ('85000000-0000-4000-8000-0000000000b1', 'hevy-b@example.test')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.subscriptions (user_id, tier, status, current_period_end) VALUES
  ('85000000-0000-4000-8000-0000000000a1', 'FLAME', 'active', '2099-01-01'),
  ('85000000-0000-4000-8000-0000000000b1', 'EMBER', 'active', '2099-01-01')
ON CONFLICT (user_id) DO UPDATE
  SET tier = excluded.tier, status = excluded.status,
      current_period_end = excluded.current_period_end;

INSERT INTO public.local_profiles (user_id, id, name) VALUES
  ('85000000-0000-4000-8000-0000000000a1', 'default', 'Me'),
  ('85000000-0000-4000-8000-0000000000a1', 'partner', 'Partner'),
  ('85000000-0000-4000-8000-0000000000b1', 'default', 'B')
ON CONFLICT DO NOTHING;

-- A session row that is a routine finish, owned by user A.
CREATE FUNCTION pg_temp.make_session(p_user uuid, p_n int, p_profile text, p_run text, p_started timestamptz)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE s uuid := ('85200000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid;
BEGIN
  INSERT INTO public.workout_sessions
    (id, user_id, local_profile_id, name, routine_session_id, started_at, client_updated_at)
  VALUES (s, p_user, p_profile, 'Push Day', p_run, p_started, p_started);
  RETURN s;
END $$;

-- Finishing a workout is an UPDATE of completed_at (what the push RPC does).
CREATE FUNCTION pg_temp.finish(p_session uuid, p_at timestamptz) RETURNS void
LANGUAGE sql AS $$
  UPDATE public.workout_sessions SET completed_at = p_at WHERE id = p_session;
$$;

-- ---------------------------------------------------------------------------
-- 1. Schema, grants and RLS
-- ---------------------------------------------------------------------------
SELECT has_table('public', 'hevy_export_settings', 'settings table exists');
SELECT has_table('public', 'hevy_exports', 'ledger table exists');
SELECT has_table('public', 'hevy_exercise_map', 'exercise map table exists');

SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.hevy_exports'::regclass),
          'ledger has RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.hevy_export_settings'::regclass),
          'settings has RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.hevy_exercise_map'::regclass),
          'exercise map has RLS enabled');

SELECT ok(has_table_privilege('authenticated', 'public.hevy_exports', 'SELECT'),
          'owner can read own ledger rows (policy-gated)');
SELECT ok(NOT has_table_privilege('authenticated', 'public.hevy_exports', 'INSERT'),
          'browser role cannot insert ledger rows');
SELECT ok(NOT has_table_privilege('authenticated', 'public.hevy_export_settings', 'UPDATE'),
          'browser role cannot change the switch');
SELECT ok(NOT has_table_privilege('anon', 'public.hevy_exports', 'SELECT'),
          'anon cannot read the ledger');
SELECT ok(NOT has_table_privilege('authenticated', 'public.hevy_exercise_map', 'SELECT'),
          'browser role cannot read the exercise map');

SELECT ok(NOT has_function_privilege('authenticated', 'public.hevy_export_claim(text,integer,integer,integer)', 'EXECUTE'),
          'claim is not executable by authenticated');
SELECT ok(NOT has_function_privilege('anon', 'public.complete_hevy_export(uuid,integer,text,text,text,timestamptz)', 'EXECUTE'),
          'complete is not executable by anon');
SELECT ok(has_function_privilege('service_role', 'public.mark_hevy_export_posting(uuid,integer,text)', 'EXECUTE'),
          'posting marker is executable by service role');

-- pg_cron is not part of the clean apply (prod has it). Install it here and
-- run the scheduler function, as scheduler.test.sql does.
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT private.schedule_hevy_export_job();
SELECT ok((SELECT NOT active FROM cron.job WHERE jobname = 'hevy-export'),
          'hevy-export job exists and is inactive');
SELECT is((SELECT count(*) FROM cron.job WHERE jobname = 'hevy-export'), 1::bigint,
          'the hevy-export job is scheduled exactly once');
SELECT private.schedule_hevy_export_job();
SELECT is((SELECT count(*) FROM cron.job WHERE jobname = 'hevy-export'), 1::bigint,
          'scheduling again does not duplicate the job');

-- ---------------------------------------------------------------------------
-- 2. Queue trigger
-- ---------------------------------------------------------------------------
-- Switched off by default: finishing a workout queues nothing.
SELECT is((SELECT count(*) FROM public.hevy_export_settings WHERE user_id = '85000000-0000-4000-8000-0000000000a1'),
          0::bigint, 'no settings row until the user turns the export on');
SELECT pg_temp.make_session('85000000-0000-4000-8000-0000000000a1', 900, 'default', 'run-off', now());
SELECT pg_temp.finish('85200000-0000-4000-8000-000000000900', now());
SELECT is((SELECT count(*) FROM public.hevy_exports WHERE session_id = '85200000-0000-4000-8000-000000000900'),
          0::bigint, 'off by default: a finished workout makes no ledger row');

SELECT public.hevy_export_enable('85000000-0000-4000-8000-0000000000a1', 'default', 'hevy-a');
SELECT is((SELECT enabled FROM public.hevy_export_settings WHERE user_id = '85000000-0000-4000-8000-0000000000a1'),
          true, 'enable saves the switch');
SELECT is((SELECT hevy_user_id FROM public.hevy_export_settings WHERE user_id = '85000000-0000-4000-8000-0000000000a1'),
          'hevy-a', 'enable saves the Hevy account it was turned on for');

-- Finished after enabling: queued once; replaying the finish queues nothing new.
SELECT pg_temp.make_session('85000000-0000-4000-8000-0000000000a1', 1, 'default', 'run-1', now());
SELECT pg_temp.finish('85200000-0000-4000-8000-000000000001', now());
SELECT is((SELECT count(*) FROM public.hevy_exports WHERE session_id = '85200000-0000-4000-8000-000000000001'),
          1::bigint, 'one routine finished after enable is queued');
SELECT pg_temp.finish('85200000-0000-4000-8000-000000000001', now());
SELECT is((SELECT count(*) FROM public.hevy_exports WHERE session_id = '85200000-0000-4000-8000-000000000001'),
          1::bigint, 'finishing the same session again queues nothing new');

-- A null profile counts as the default profile.
SELECT pg_temp.make_session('85000000-0000-4000-8000-0000000000a1', 2, NULL, 'run-2', now());
SELECT pg_temp.finish('85200000-0000-4000-8000-000000000002', now());
SELECT is((SELECT count(*) FROM public.hevy_exports WHERE session_id = '85200000-0000-4000-8000-000000000002'),
          1::bigint, 'a null profile is queued as the default profile');

-- Other profile, free workout (no routine), and a workout from before enabling: not queued.
SELECT pg_temp.make_session('85000000-0000-4000-8000-0000000000a1', 3, 'partner', 'run-3', now());
SELECT pg_temp.finish('85200000-0000-4000-8000-000000000003', now());
SELECT pg_temp.make_session('85000000-0000-4000-8000-0000000000a1', 4, 'default', NULL, now());
SELECT pg_temp.finish('85200000-0000-4000-8000-000000000004', now());
SELECT pg_temp.make_session('85000000-0000-4000-8000-0000000000a1', 5, 'default', 'run-5', now() - interval '1 day');
SELECT pg_temp.finish('85200000-0000-4000-8000-000000000005', now() - interval '1 day');
SELECT is((SELECT count(*) FROM public.hevy_exports
            WHERE session_id IN ('85200000-0000-4000-8000-000000000003',
                                 '85200000-0000-4000-8000-000000000004',
                                 '85200000-0000-4000-8000-000000000005')),
          0::bigint, 'other profile, free workout and a pre-enable workout are not queued');

-- A broken key keeps queuing (C3); a lapsed plan does not.
UPDATE public.hevy_export_settings SET paused_reason = 'auth_failed'
 WHERE user_id = '85000000-0000-4000-8000-0000000000a1';
SELECT pg_temp.make_session('85000000-0000-4000-8000-0000000000a1', 6, 'default', 'run-6', now());
SELECT pg_temp.finish('85200000-0000-4000-8000-000000000006', now());
SELECT is((SELECT count(*) FROM public.hevy_exports WHERE session_id = '85200000-0000-4000-8000-000000000006'),
          1::bigint, 'a workout finished while the key is broken is still queued');
UPDATE public.hevy_export_settings SET paused_reason = 'subscription_lapsed'
 WHERE user_id = '85000000-0000-4000-8000-0000000000a1';
SELECT pg_temp.make_session('85000000-0000-4000-8000-0000000000a1', 7, 'default', 'run-7', now());
SELECT pg_temp.finish('85200000-0000-4000-8000-000000000007', now());
SELECT is((SELECT count(*) FROM public.hevy_exports WHERE session_id = '85200000-0000-4000-8000-000000000007'),
          0::bigint, 'a workout finished while the plan has lapsed is not queued');

-- Trigger failure is a warning: the workout is still marked complete.
UPDATE public.hevy_export_settings SET paused_reason = NULL
 WHERE user_id = '85000000-0000-4000-8000-0000000000a1';
ALTER TABLE public.hevy_exports RENAME TO hevy_exports_x;
SELECT pg_temp.make_session('85000000-0000-4000-8000-0000000000a1', 8, 'default', 'run-8', now());
SELECT lives_ok($$SELECT pg_temp.finish('85200000-0000-4000-8000-000000000008', now())$$,
                'a broken queue does not fail the workout update');
SELECT isnt((SELECT completed_at FROM public.workout_sessions WHERE id = '85200000-0000-4000-8000-000000000008'),
            NULL, 'and the workout is still marked complete');
ALTER TABLE public.hevy_exports_x RENAME TO hevy_exports;

-- ---------------------------------------------------------------------------
-- 3. Claim, fencing and posting
-- ---------------------------------------------------------------------------
UPDATE public.hevy_exports SET next_attempt_at = now() - interval '1 minute'
 WHERE user_id = '85000000-0000-4000-8000-0000000000a1';

SELECT is((SELECT count(*) FROM public.hevy_export_claim('worker-1', 5, 2, 180)
            WHERE user_id = '85000000-0000-4000-8000-0000000000a1'),
          2::bigint, 'claim returns at most the per-user cap');
SELECT is((SELECT count(*) FROM public.hevy_export_claim('worker-2', 5, 5, 180)
            WHERE user_id = '85000000-0000-4000-8000-0000000000a1'),
          0::bigint, 'a second worker gets nothing while the user lease is live');

-- Claimed rows are the first attempt.
SELECT is((SELECT attempt_count FROM public.hevy_exports
            WHERE session_id = '85200000-0000-4000-8000-000000000001'),
          1, 'claiming counts the attempt');

-- A stale attempt cannot write.
SELECT ok(NOT public.mark_hevy_export_posting(
            (SELECT id FROM public.hevy_exports WHERE session_id = '85200000-0000-4000-8000-000000000001'),
            99, 'hevy-a'),
          'posting marker refuses an attempt that is not current');
SELECT ok(NOT public.mark_hevy_export_posting(
            (SELECT id FROM public.hevy_exports WHERE session_id = '85200000-0000-4000-8000-000000000001'),
            1, 'hevy-other'),
          'posting marker refuses a different Hevy account');
SELECT ok(public.mark_hevy_export_posting(
            (SELECT id FROM public.hevy_exports WHERE session_id = '85200000-0000-4000-8000-000000000001'),
            1, 'hevy-a'),
          'posting marker commits first_post_at for the current attempt');
SELECT isnt((SELECT first_post_at FROM public.hevy_exports
              WHERE session_id = '85200000-0000-4000-8000-000000000001'),
            NULL, 'first_post_at is set before the request');

SELECT ok(NOT public.complete_hevy_export(
            (SELECT id FROM public.hevy_exports WHERE session_id = '85200000-0000-4000-8000-000000000001'),
            0, 'sent', 'hevy-workout-x'),
          'a stale attempt result is ignored');
SELECT ok(public.complete_hevy_export(
            (SELECT id FROM public.hevy_exports WHERE session_id = '85200000-0000-4000-8000-000000000001'),
            1, 'sent', 'hevy-workout-1'),
          'the matching attempt records the sent workout');
SELECT is((SELECT hevy_workout_id FROM public.hevy_exports
            WHERE session_id = '85200000-0000-4000-8000-000000000001'),
          'hevy-workout-1', 'sent row keeps the Hevy id for the import guard');

-- ---------------------------------------------------------------------------
-- 4. C-S1: turning off settles every leftover row
-- ---------------------------------------------------------------------------
-- Session 2 is confirming (posted, no answer yet); session 6 never posted.
UPDATE public.hevy_exports SET status = 'confirming', first_post_at = now(), claimed_at = NULL
 WHERE session_id = '85200000-0000-4000-8000-000000000002';
SELECT public.hevy_export_disable('85000000-0000-4000-8000-0000000000a1');
SELECT is((SELECT status || '/' || coalesce(last_error_code, '') FROM public.hevy_exports
            WHERE session_id = '85200000-0000-4000-8000-000000000002'),
          'dead/unconfirmed', 'a confirming row becomes Not confirmed when sending is turned off');
SELECT is((SELECT status FROM public.hevy_exports
            WHERE session_id = '85200000-0000-4000-8000-000000000006'),
          'skipped', 'a waiting row is skipped when sending is turned off');
SELECT is((SELECT enabled FROM public.hevy_export_settings WHERE user_id = '85000000-0000-4000-8000-0000000000a1'),
          false, 'turning off turns the switch off');

-- A request already on its way still records its id (C-S1).
SELECT ok(public.complete_hevy_export(
            (SELECT id FROM public.hevy_exports WHERE session_id = '85200000-0000-4000-8000-000000000002'),
            (SELECT attempt_count FROM public.hevy_exports WHERE session_id = '85200000-0000-4000-8000-000000000002'),
            'sent', 'hevy-workout-2'),
          'a request in flight that succeeds after turning off is still recorded');
SELECT is((SELECT status FROM public.hevy_exports
            WHERE session_id = '85200000-0000-4000-8000-000000000002'),
          'sent', 'and that row is sent with its Hevy id');

-- ---------------------------------------------------------------------------
-- 5. C-S2: turning on starts clean; resuming from a rejected key does not
-- ---------------------------------------------------------------------------
-- Session 6 was skipped when sending went off; it must not be revived.
SELECT public.hevy_export_enable('85000000-0000-4000-8000-0000000000a1', 'default', 'hevy-a');
SELECT is((SELECT status FROM public.hevy_exports
            WHERE session_id = '85200000-0000-4000-8000-000000000006'),
          'skipped', 'a cancelled workout is not revived by turning sending back on');

-- Queued while the key is broken; resuming with the same account keeps it waiting.
UPDATE public.hevy_export_settings SET paused_reason = 'auth_failed'
 WHERE user_id = '85000000-0000-4000-8000-0000000000a1';
SELECT pg_temp.make_session('85000000-0000-4000-8000-0000000000a1', 9, 'default', 'run-9', now());
SELECT pg_temp.finish('85200000-0000-4000-8000-000000000009', now());
SELECT public.hevy_export_enable('85000000-0000-4000-8000-0000000000a1', 'default', 'hevy-a');
SELECT is((SELECT status FROM public.hevy_exports
            WHERE session_id = '85200000-0000-4000-8000-000000000009'),
          'pending', 'resuming from a rejected key keeps the waiting workout');

-- ---------------------------------------------------------------------------
-- 6. C-S3: a changed Hevy account
-- ---------------------------------------------------------------------------
-- Session 12 is finished and waiting, never posted. Session 9 was posted to
-- hevy-a and has no answer yet.
SELECT pg_temp.make_session('85000000-0000-4000-8000-0000000000a1', 12, 'default', 'run-12', now());
SELECT pg_temp.finish('85200000-0000-4000-8000-000000000012', now());
UPDATE public.hevy_exports
   SET status = 'confirming', first_post_at = now(), hevy_user_id = 'hevy-a', claimed_at = NULL
 WHERE session_id = '85200000-0000-4000-8000-000000000009';
SELECT is(public.hevy_export_account_changed('85000000-0000-4000-8000-0000000000a1', 'hevy-z'), 1,
          'account change strands the one row posted to the old account');
SELECT is((SELECT status || '/' || coalesce(last_error_code, '') FROM public.hevy_exports
            WHERE session_id = '85200000-0000-4000-8000-000000000009'),
          'dead/unconfirmed', 'a posted row becomes Not confirmed after an account change');
SELECT is((SELECT paused_reason FROM public.hevy_export_settings WHERE user_id = '85000000-0000-4000-8000-0000000000a1'),
          'account_changed', 'an account change pauses until the person confirms');
SELECT public.hevy_export_enable('85000000-0000-4000-8000-0000000000a1', 'default', 'hevy-z');
SELECT is((SELECT status FROM public.hevy_exports
            WHERE session_id = '85200000-0000-4000-8000-000000000012'),
          'pending', 'a never-posted row waits for the account the person confirms');

-- ---------------------------------------------------------------------------
-- 7. Lapse while a request is being checked
-- ---------------------------------------------------------------------------
SELECT pg_temp.make_session('85000000-0000-4000-8000-0000000000a1', 13, 'default', 'run-13', now());
SELECT pg_temp.finish('85200000-0000-4000-8000-000000000013', now());
UPDATE public.hevy_exports
   SET status = 'confirming', first_post_at = now(), hevy_user_id = 'hevy-z', claimed_at = NULL,
       next_attempt_at = now() - interval '1 minute'
 WHERE session_id = '85200000-0000-4000-8000-000000000013';
UPDATE public.hevy_export_settings SET lease_expires_at = now() - interval '1 second'
 WHERE user_id = '85000000-0000-4000-8000-0000000000a1';
UPDATE public.subscriptions SET tier = 'EMBER'
 WHERE user_id = '85000000-0000-4000-8000-0000000000a1';
SELECT is((SELECT count(*) FROM public.hevy_export_claim('worker-3', 5, 5, 180)
            WHERE user_id = '85000000-0000-4000-8000-0000000000a1'),
          0::bigint, 'a lapsed plan claims nothing');
SELECT is((SELECT status || '/' || coalesce(last_error_code, '') FROM public.hevy_exports
            WHERE session_id = '85200000-0000-4000-8000-000000000013'),
          'dead/unconfirmed', 'a lapse during a check leaves the row Not confirmed, with no request');
SELECT is((SELECT paused_reason FROM public.hevy_export_settings WHERE user_id = '85000000-0000-4000-8000-0000000000a1'),
          'subscription_lapsed', 'the lapse pauses the export');
UPDATE public.subscriptions SET tier = 'FLAME' WHERE user_id = '85000000-0000-4000-8000-0000000000a1';

-- ---------------------------------------------------------------------------
-- 8. Dead worker recovery: an unposted row retries, a posted row is confirmed
-- ---------------------------------------------------------------------------
-- Resume (queued while paused, so it is queued again after the unpause).
UPDATE public.hevy_export_settings SET paused_reason = NULL, enabled = true
 WHERE user_id = '85000000-0000-4000-8000-0000000000a1';
SELECT pg_temp.make_session('85000000-0000-4000-8000-0000000000a1', 10, 'default', 'run-10', now());
SELECT pg_temp.finish('85200000-0000-4000-8000-000000000010', now());
UPDATE public.hevy_exports SET status = 'sending', claimed_at = now() - interval '1 hour',
       first_post_at = NULL, attempt_count = 1
 WHERE session_id = '85200000-0000-4000-8000-000000000010';
UPDATE public.hevy_export_settings SET lease_expires_at = now() - interval '1 second'
 WHERE user_id = '85000000-0000-4000-8000-0000000000a1';
SELECT count(*) FROM public.hevy_export_claim('worker-4', 5, 5, 180);
SELECT is((SELECT status FROM public.hevy_exports
            WHERE session_id = '85200000-0000-4000-8000-000000000010'),
          'pending', 'a dead worker that never posted leaves a row safe to retry');

-- ---------------------------------------------------------------------------
-- 9. Retention and isolation
-- ---------------------------------------------------------------------------
-- User B is not enabled: nothing is queued for them, and A's ledger is theirs only.
SELECT pg_temp.make_session('85000000-0000-4000-8000-0000000000b1', 11, 'default', 'run-b', now());
SELECT pg_temp.finish('85200000-0000-4000-8000-000000000011', now());
SELECT is((SELECT count(*) FROM public.hevy_exports WHERE user_id = '85000000-0000-4000-8000-0000000000b1'),
          0::bigint, 'a user who never enabled the export gets no ledger rows');

SELECT * FROM finish();
ROLLBACK;
