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
