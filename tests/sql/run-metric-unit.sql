-- Run with psql -X -d metric_unit_552_test -f tests/sql/run-metric-unit.sql
-- Requires an EMPTY, DISPOSABLE local PostgreSQL database and the dblink extension.
\set ON_ERROR_STOP on
DO $$ BEGIN
  IF current_database() <> 'metric_unit_552_test' OR EXISTS (
    SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('auth','public','private') AND c.relkind IN ('r','v','p')
  ) THEN RAISE EXCEPTION 'expected empty disposable metric_unit_552_test'; END IF;
END $$;
\ir sync-reliability-bootstrap.sql
\ir metric-unit-fixture.sql
\ir ../../supabase/migrations/20260925200000_set_telemetry_storage.sql
\ir ../../supabase/migrations/20261002100000_paired_rep_power_contract.sql
\ir ../../supabase/migrations/20261128000000_metric_unit_version.sql
\ir ../../supabase/migrations/20261128000001_metric_unit_pull.sql
\ir ../../supabase/migrations/20261128000002_metric_unit_children.sql
-- Idempotence against the actual storage/view/RPC definitions.
\ir ../../supabase/migrations/20261128000000_metric_unit_version.sql
\ir ../../supabase/migrations/20261128000001_metric_unit_pull.sql
\ir ../../supabase/migrations/20261128000002_metric_unit_children.sql
\ir metric-unit-pull.test.sql
\ir metric-unit-children.test.sql
\ir metric-unit-replacement.test.sql
\ir metric-unit-concurrency.test.sql
