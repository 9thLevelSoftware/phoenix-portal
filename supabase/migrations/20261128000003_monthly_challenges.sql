-- The only challenges ever created were the six seeded by
-- 20260217_phase10_tables.sql, which ran for 30 and 60 days. Nothing creates
-- more, so the Challenges page has had nothing current to join since.
--
--   1. private.ensure_monthly_challenges(timestamptz): creates the calendar
--      month's standard set (UTC months). Idempotent per challenge type and
--      month start, so an operator can edit a row or set is_active = false and
--      it stays that way. (Deleting a row makes the next run create it again.)
--      With fewer than 14 days left in the month it creates nothing, because
--      the targets would be out of reach.
--   2. pg_cron job `ensure-monthly-challenges`, daily at 00:05 UTC, so a missed
--      run on the 1st is made up the next day. Same scheduling shape as
--      20260920006400: repair drift, never touch `active` on a re-apply.
--
-- `prize` is left NULL: nothing in the product awards one.
--
-- To change the monthly set, replace the function in a new migration. To pause:
--   SELECT cron.alter_job((SELECT jobid FROM cron.job
--     WHERE jobname = 'ensure-monthly-challenges'), active := false);
--
-- Idempotent: safe to re-run.

BEGIN;

CREATE OR REPLACE FUNCTION private.ensure_monthly_challenges(
  p_now timestamptz DEFAULT now()
)
RETURNS integer
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  v_start timestamptz := date_trunc('month', p_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_next timestamptz := (date_trunc('month', p_now AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC';
  v_month text := to_char(p_now AT TIME ZONE 'UTC', 'FMMonth');
  v_created integer;
BEGIN
  IF v_next - p_now < interval '14 days' THEN
    RETURN 0;
  END IF;

  -- Two overlapping runs must not both see "none yet".
  PERFORM pg_advisory_xact_lock(hashtext('private.ensure_monthly_challenges'));

  INSERT INTO public.challenges
    (name, description, challenge_type, target_value, target_unit,
     start_date, end_date, difficulty)
  SELECT v_month || ' ' || t.name, t.description, t.challenge_type,
         t.target_value, t.target_unit, v_start, v_next - interval '1 second',
         t.difficulty
  FROM (VALUES
    ('Consistency Challenge', 'Complete 12 workouts this month.',
     'frequency', 12, 'workouts', 'easy'),
    ('Volume Challenge', 'Lift 50,000 kg of total volume this month.',
     'volume', 50000, 'kg', 'medium'),
    ('Streak Challenge', 'Train on 5 days in a row this month.',
     'streak', 5, 'days', 'medium'),
    ('PR Challenge', 'Set 5 personal records this month, in any exercise.',
     'pr_count', 5, 'PRs', 'hard')
  ) AS t(name, description, challenge_type, target_value, target_unit, difficulty)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.challenges c
    WHERE c.challenge_type = t.challenge_type
      AND c.start_date = v_start
  );

  GET DIAGNOSTICS v_created = ROW_COUNT;
  RETURN v_created;
END
$fn$;

REVOKE ALL ON FUNCTION private.ensure_monthly_challenges(timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION private.ensure_monthly_challenges(timestamptz) IS
  'Creates the current UTC month''s standard challenges if missing. Called daily by pg_cron.';

CREATE OR REPLACE FUNCTION private.schedule_monthly_challenges_job()
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  c_jobname CONSTANT text := 'ensure-monthly-challenges';
  c_schedule CONSTANT text := '5 0 * * *';
  c_command CONSTANT text := 'SELECT private.ensure_monthly_challenges()';
  v_jobid bigint;
  v_schedule text;
  v_command text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE NOTICE 'pg_cron not installed; skip scheduling %', c_jobname;
    RETURN;
  END IF;

  EXECUTE 'SELECT jobid, schedule, command FROM cron.job WHERE jobname = $1 ORDER BY jobid LIMIT 1'
    INTO v_jobid, v_schedule, v_command
    USING c_jobname;

  IF v_jobid IS NULL THEN
    PERFORM cron.schedule(c_jobname, c_schedule, c_command);
  ELSIF v_schedule IS DISTINCT FROM c_schedule OR v_command IS DISTINCT FROM c_command THEN
    PERFORM cron.alter_job(v_jobid, schedule := c_schedule, command := c_command);
  END IF;
END
$fn$;

REVOKE ALL ON FUNCTION private.schedule_monthly_challenges_job()
  FROM PUBLIC, anon, authenticated, service_role;

SELECT private.schedule_monthly_challenges_job();
SELECT private.ensure_monthly_challenges();

COMMIT;
