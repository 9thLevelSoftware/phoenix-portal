\set ON_ERROR_STOP on
-- Prerequisite: sync-reliability-bootstrap.sql, in a disposable PostgreSQL DB.
-- Match the deployed session RPC's enumerated types.
ALTER TABLE public.workout_sessions
  ADD COLUMN client_updated_at timestamptz,
  ALTER COLUMN avg_velocity_mps TYPE real,
  ALTER COLUMN avg_asymmetry_pct TYPE real,
  ALTER COLUMN velocity_loss_pct TYPE real,
  ALTER COLUMN form_score TYPE integer,
  ALTER COLUMN peak_force_n TYPE real,
  ALTER COLUMN estimated_calories TYPE real,
  ALTER COLUMN heaviest_lift_kg TYPE real,
  ALTER COLUMN eccentric_load TYPE integer,
  ALTER COLUMN echo_level TYPE integer;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT 'service_role'::text $$;
CREATE SCHEMA private;
CREATE FUNCTION public.user_has_min_tier(text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
ALTER TABLE public.exercises ADD COLUMN cable_count smallint;
ALTER TABLE public.workout_sessions ADD COLUMN completed_at timestamptz;
ALTER TABLE public.exercise_progress ADD COLUMN recorded_at timestamptz, ADD COLUMN max_weight_kg numeric,
  ADD COLUMN total_volume_kg numeric, ADD COLUMN estimated_1rm_kg numeric,
  ADD COLUMN velocity_estimated_1rm_kg numeric, ADD COLUMN max_reps int, ADD COLUMN set_count int;
