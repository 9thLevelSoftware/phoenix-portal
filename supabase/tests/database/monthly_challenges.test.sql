-- private.ensure_monthly_challenges and its pg_cron job
-- (20261128000003_monthly_challenges.sql).
-- Fixed dates far in the future, so rows the migration created cannot collide.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT no_plan();

SELECT ok(
    NOT EXISTS (
        SELECT 1
        FROM pg_proc p
        CROSS JOIN (VALUES ('anon'), ('authenticated'), ('service_role')) AS r(rolname)
        WHERE p.pronamespace = 'private'::regnamespace
          AND p.proname IN ('ensure_monthly_challenges', 'schedule_monthly_challenges_job')
          AND has_function_privilege(r.rolname, p.oid, 'EXECUTE')
    ),
    'API roles cannot run the challenge functions'
);

SELECT is(
    private.ensure_monthly_challenges('2090-03-01T00:05:00Z'),
    4,
    'creates four challenges for a new month'
);
SELECT is(
    private.ensure_monthly_challenges('2090-03-02T00:05:00Z'),
    0,
    're-running in the same month creates nothing'
);
SELECT results_eq(
    $$ SELECT DISTINCT start_date, end_date, is_active, prize
       FROM public.challenges WHERE start_date >= '2090-01-01' $$,
    $$ VALUES ('2090-03-01T00:00:00Z'::timestamptz, '2090-03-31T23:59:59Z'::timestamptz, true, NULL::text) $$,
    'they cover the UTC calendar month, are active and promise no prize'
);
SELECT results_eq(
    $$ SELECT challenge_type FROM public.challenges
       WHERE start_date >= '2090-01-01' ORDER BY challenge_type $$,
    ARRAY['frequency', 'pr_count', 'streak', 'volume'],
    'one challenge per type'
);

UPDATE public.challenges SET is_active = false, name = 'Edited'
WHERE start_date = '2090-03-01T00:00:00Z' AND challenge_type = 'streak';
SELECT is(
    private.ensure_monthly_challenges('2090-03-03T00:05:00Z'),
    0,
    'a challenge the operator edited or retired is not recreated'
);

SELECT is(
    private.ensure_monthly_challenges('2090-04-25T00:05:00Z'),
    0,
    'creates nothing when too little of the month is left'
);
SELECT is(
    private.ensure_monthly_challenges('2090-04-02T00:05:00Z'),
    4,
    'a run missed on the 1st is made up later'
);

-- The migration schedules the job only where pg_cron exists.
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT private.schedule_monthly_challenges_job();

SELECT results_eq(
    $$ SELECT schedule, command FROM cron.job WHERE jobname = 'ensure-monthly-challenges' $$,
    $$ VALUES ('5 0 * * *', 'SELECT private.ensure_monthly_challenges()') $$,
    'the job exists exactly once with the expected schedule and command'
);

SELECT cron.alter_job(
    (SELECT jobid FROM cron.job WHERE jobname = 'ensure-monthly-challenges'),
    schedule := '0 4 * * *', active := false
);
SELECT private.schedule_monthly_challenges_job();
SELECT results_eq(
    $$ SELECT schedule, active FROM cron.job WHERE jobname = 'ensure-monthly-challenges' $$,
    $$ VALUES ('5 0 * * *', false) $$,
    're-apply repairs the schedule and leaves a paused job paused'
);

SELECT * FROM finish();
ROLLBACK;
