-- Claude connector (issue #1558), phase 1: grants, tokens and token functions.
-- Migration 20261230220000_mcp_connector.sql.
--
-- What must hold:
--   * token rules hold in SQL: single-use codes, rotation with a 60 second
--     window (first used_at kept), reuse after the window revokes the grant,
--     and token functions return a status and never raise (D8, D12);
--   * the 10 active-connection cap counts only live grants, and abandoned
--     approvals do not use it up (D7, signoff 2);
--   * a profile link cascades on profile delete and never widens a grant
--     (D6, signoff 3); NULL means all profiles;
--   * browser roles cannot read tokens, write grants or run token functions;
--   * account deletion removes grants and tokens (FP-6);
--   * cleanup deletes tokens by expires_at only and revokes grants with no
--     unexpired token; revoke is scoped to the owning user.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT no_plan();

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE r (n serial, name text, pass boolean);
GRANT ALL ON r TO PUBLIC;
GRANT ALL ON SEQUENCE r_n_seq TO PUBLIC;

INSERT INTO auth.users (id, email) VALUES
    ('e1e1e1e1-0000-4000-8000-00000000000a'::uuid, 'mcp-a@example.test'),
    ('e1e1e1e1-0000-4000-8000-00000000000b'::uuid, 'mcp-b@example.test'),
    ('e1e1e1e1-0000-4000-8000-00000000000c'::uuid, 'mcp-c@example.test'),
    ('e1e1e1e1-0000-4000-8000-00000000000d'::uuid, 'mcp-d@example.test'),
    ('e1e1e1e1-0000-4000-8000-00000000000e'::uuid, 'mcp-e@example.test'),
    ('e1e1e1e1-0000-4000-8000-00000000000f'::uuid, 'mcp-f@example.test');

INSERT INTO local_profiles (user_id, id, name) VALUES
    ('e1e1e1e1-0000-4000-8000-00000000000a'::uuid, '11111111-1111-4111-8111-111111111111', 'A profile'),
    ('e1e1e1e1-0000-4000-8000-00000000000e'::uuid, '22222222-2222-4222-8222-222222222222', 'E profile one'),
    ('e1e1e1e1-0000-4000-8000-00000000000e'::uuid, '33333333-3333-4333-8333-333333333333', 'E profile two');

CREATE FUNCTION pg_temp.h(t text) RETURNS text LANGUAGE sql AS $$
    SELECT encode(sha256(convert_to(t, 'UTF8')), 'hex')
$$;

CREATE FUNCTION pg_temp.new_grant(u uuid, p text, code text) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE g uuid;
BEGIN
    INSERT INTO public.mcp_grants (user_id, client_id, local_profile_id)
    VALUES (u, 'claude', p) RETURNING id INTO g;
    INSERT INTO public.mcp_tokens (token_hash, grant_id, kind, expires_at, used_at, redirect_uri, code_challenge)
    VALUES (pg_temp.h(code), g, 'code', now() + interval '5 min', NULL, 'https://cb', 'chal');
    RETURN g;
END
$$;

-- ---------------------------------------------------------------------------
-- Shape, RLS and grants
-- ---------------------------------------------------------------------------
SELECT diag('database:mcp-connector-shape-and-grants');

SELECT ok(
    (SELECT bool_and(c.relrowsecurity) FROM pg_class c
      WHERE c.oid IN ('public.mcp_grants'::regclass, 'public.mcp_tokens'::regclass)),
    'RLS is enabled on mcp_grants and mcp_tokens');

SELECT is(
    (SELECT count(*)::int
       FROM (VALUES ('public.mcp_grants'), ('public.mcp_tokens')) AS t(rel)
      CROSS JOIN (VALUES ('anon'), ('authenticated')) AS r(role)
      CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) AS p(priv)
      WHERE has_table_privilege(r.role, t.rel, p.priv)
        AND NOT (r.role = 'authenticated' AND p.priv = 'SELECT' AND t.rel = 'public.mcp_grants')),
    0,
    'browser roles have no table privilege on mcp tables beyond owner SELECT on mcp_grants');

SELECT is(
    (SELECT count(*)::int
       FROM (VALUES ('public.create_mcp_grant(uuid,text,text,text,text,text)'),
                    ('public.exchange_mcp_code(text,text,text,text,text,text)'),
                    ('public.refresh_mcp_token(text,text,text,text)'),
                    ('public.revoke_mcp_grant(uuid,uuid)'),
                    ('private.cleanup_mcp_connector()'),
                    ('private.schedule_mcp_jobs()')) AS f(sig)
      CROSS JOIN (VALUES ('anon'), ('authenticated')) AS r(role)
      WHERE has_function_privilege(r.role, f.sig, 'EXECUTE')),
    0,
    'no browser role can execute any mcp function');

SELECT is(
    (SELECT count(*)::int
       FROM (VALUES ('public.create_mcp_grant(uuid,text,text,text,text,text)'),
                    ('public.exchange_mcp_code(text,text,text,text,text,text)'),
                    ('public.refresh_mcp_token(text,text,text,text)'),
                    ('public.revoke_mcp_grant(uuid,uuid)')) AS f(sig)
      WHERE has_function_privilege('service_role', f.sig, 'EXECUTE')),
    4,
    'service_role executes the four token and grant functions');

SELECT ok(
    EXISTS (SELECT 1 FROM pg_constraint c
             WHERE c.conname = 'mcp_grants_profile_fkey'
               AND c.confdeltype = 'c'
               AND c.confrelid = 'public.local_profiles'::regclass),
    'the profile link cascades on profile delete (D6)');

SELECT ok(
    EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'private' AND p.proname = 'cleanup_mcp_connector'),
    'the cleanup function private.cleanup_mcp_connector() exists');

SELECT lives_ok(
    'SELECT private.schedule_mcp_jobs()',
    'the scheduler runs without error whether or not pg_cron is installed');

-- ---------------------------------------------------------------------------
-- Trial checks (integration-probe-test.sql, 17 checks), ported to pgTAP.
-- ---------------------------------------------------------------------------
SELECT diag('database:mcp-token-rules');

DO $$
DECLARE
    a uuid := 'e1e1e1e1-0000-4000-8000-00000000000a';
    g uuid;
    s text;
    n int;
BEGIN
    g := pg_temp.new_grant(a, null, 'c1');
    s := public.exchange_mcp_code(pg_temp.h('c1'), 'claude', 'https://cb', 'chal', pg_temp.h('a1'), pg_temp.h('r1'));
    INSERT INTO r(name, pass) VALUES ('code exchange succeeds once', s = 'ok');

    s := public.refresh_mcp_token(pg_temp.h('r1'), 'claude', pg_temp.h('a2'), pg_temp.h('r2'));
    INSERT INTO r(name, pass) VALUES ('refresh rotates', s = 'ok');

    s := public.refresh_mcp_token(pg_temp.h('r1'), 'claude', pg_temp.h('a3'), pg_temp.h('r3'));
    INSERT INTO r(name, pass) VALUES ('old refresh still works inside 60 s', s = 'ok');

    UPDATE public.mcp_tokens SET used_at = now() - interval '61 s' WHERE token_hash = pg_temp.h('r1');
    s := public.refresh_mcp_token(pg_temp.h('r1'), 'claude', pg_temp.h('a4'), pg_temp.h('r4'));
    INSERT INTO r(name, pass)
    SELECT 'old refresh after 60 s revokes the grant', s = 'replayed' AND revoked_at IS NOT NULL
      FROM public.mcp_grants WHERE id = g;

    s := public.refresh_mcp_token(pg_temp.h('r3'), 'claude', pg_temp.h('a5'), pg_temp.h('r5'));
    INSERT INTO r(name, pass) VALUES ('newest refresh is dead after revocation', s = 'invalid');

    g := pg_temp.new_grant(a, null, 'c2');
    PERFORM public.exchange_mcp_code(pg_temp.h('c2'), 'claude', 'https://cb', 'chal', pg_temp.h('b1'), pg_temp.h('s1'));
    s := public.exchange_mcp_code(pg_temp.h('c2'), 'claude', 'https://cb', 'chal', pg_temp.h('b2'), pg_temp.h('s2'));
    INSERT INTO r(name, pass)
    SELECT 'second use of a code revokes the grant', s = 'replayed' AND revoked_at IS NOT NULL
      FROM public.mcp_grants WHERE id = g;

    FOR n IN 1..4 LOOP
        g := pg_temp.new_grant(a, null, 'd' || n);
        IF n = 4 THEN
            UPDATE public.mcp_tokens SET expires_at = now() - interval '1 s' WHERE token_hash = pg_temp.h('d4');
        END IF;
        s := public.exchange_mcp_code(
            pg_temp.h('d' || n),
            CASE n WHEN 1 THEN 'evil' ELSE 'claude' END,
            CASE n WHEN 2 THEN 'https://evil' ELSE 'https://cb' END,
            CASE n WHEN 3 THEN 'bad' ELSE 'chal' END,
            pg_temp.h('e' || n), pg_temp.h('f' || n));
        INSERT INTO r(name, pass) VALUES (
            (ARRAY['wrong client', 'wrong redirect', 'wrong PKCE', 'expired code'])[n] || ' refused, no tokens',
            s = 'invalid' AND NOT EXISTS (SELECT 1 FROM public.mcp_tokens WHERE token_hash = pg_temp.h('e' || n)));
    END LOOP;

    -- Profile deletion removes the one-profile grant. It never widens it.
    g := pg_temp.new_grant(a, '11111111-1111-4111-8111-111111111111', 'p1');
    DELETE FROM public.local_profiles
     WHERE user_id = a AND id = '11111111-1111-4111-8111-111111111111';
    INSERT INTO r(name, pass) VALUES (
        'deleting the profile deletes the grant, never widens it',
        NOT EXISTS (SELECT 1 FROM public.mcp_grants WHERE id = g));
END
$$;

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"e1e1e1e1-0000-4000-8000-00000000000b","role":"authenticated"}', false) \g /dev/null
INSERT INTO r(name, pass) SELECT 'user B sees none of A''s grants', count(*) = 0 FROM public.mcp_grants;
SELECT set_config('request.jwt.claims', '{"sub":"e1e1e1e1-0000-4000-8000-00000000000a","role":"authenticated"}', false) \g /dev/null
INSERT INTO r(name, pass) SELECT 'user A sees own grants', count(*) > 0 FROM public.mcp_grants;
RESET ROLE;

INSERT INTO r(name, pass)
SELECT 'browser roles cannot read tokens',
       NOT has_table_privilege('authenticated', 'public.mcp_tokens', 'SELECT')
       AND NOT has_table_privilege('anon', 'public.mcp_tokens', 'SELECT');
INSERT INTO r(name, pass)
SELECT 'browser roles cannot write grants',
       NOT has_table_privilege('authenticated', 'public.mcp_grants', 'INSERT,UPDATE,DELETE')
       AND NOT has_table_privilege('anon', 'public.mcp_grants', 'SELECT,INSERT,UPDATE,DELETE');
INSERT INTO r(name, pass)
SELECT 'browser roles cannot run the token functions',
       NOT has_function_privilege('authenticated', 'public.refresh_mcp_token(text,text,text,text)', 'EXECUTE')
       AND NOT has_function_privilege('anon', 'public.exchange_mcp_code(text,text,text,text,text,text)', 'EXECUTE');

DELETE FROM auth.users WHERE id = 'e1e1e1e1-0000-4000-8000-00000000000a';
INSERT INTO r(name, pass)
SELECT 'account deletion removes grants and tokens',
       (SELECT count(*) FROM public.mcp_grants) = 0
       AND (SELECT count(*) FROM public.mcp_tokens) = 0;

SELECT ok(coalesce(pass, false), name) FROM r ORDER BY n;

-- ---------------------------------------------------------------------------
-- Acceptance additions: cap, abandoned approvals, D8 window, cleanup, revoke
-- ---------------------------------------------------------------------------
SELECT diag('database:mcp-cap-and-cleanup');

-- Ten abandoned approvals (codes expired unused) must not use up the cap.
DO $$
DECLARE
    c uuid := 'e1e1e1e1-0000-4000-8000-00000000000c';
    i int;
    v record;
BEGIN
    FOR i IN 1..10 LOOP
        SELECT * INTO v FROM public.create_mcp_grant(c, 'claude', NULL,
            pg_temp.h('abandon' || i), 'https://cb', 'chal');
        UPDATE public.mcp_tokens SET expires_at = now() - interval '1 s'
         WHERE token_hash = pg_temp.h('abandon' || i);
    END LOOP;
    SELECT * INTO v FROM public.create_mcp_grant(c, 'claude', NULL,
        pg_temp.h('after-abandon'), 'https://cb', 'chal');
    INSERT INTO r(name, pass) VALUES ('ten abandoned approvals do not block the next approval',
        v.result_status = 'ok');
    INSERT INTO r(name, pass) SELECT 'abandoned grants are revoked, not left live',
        (SELECT count(*) FROM public.mcp_grants WHERE user_id = c AND revoked_at IS NOT NULL) = 10;
END
$$;

-- Ten live connections: the eleventh is refused and writes nothing.
DO $$
DECLARE
    d uuid := 'e1e1e1e1-0000-4000-8000-00000000000d';
    i int;
    v record;
    before_count int;
BEGIN
    FOR i IN 1..10 LOOP
        SELECT * INTO v FROM public.create_mcp_grant(d, 'claude', NULL,
            pg_temp.h('live' || i), 'https://cb', 'chal');
        INSERT INTO r(name, pass) VALUES ('live approval ' || i || ' succeeds', v.result_status = 'ok');
    END LOOP;
    SELECT count(*) INTO before_count FROM public.mcp_grants WHERE user_id = d;
    SELECT * INTO v FROM public.create_mcp_grant(d, 'claude', NULL,
        pg_temp.h('live11'), 'https://cb', 'chal');
    INSERT INTO r(name, pass) VALUES ('an eleventh live connection is refused', v.result_status = 'limit_reached'
        AND v.result_grant_id IS NULL);
    INSERT INTO r(name, pass) SELECT 'a refused approval writes no grant or code',
        (SELECT count(*) FROM public.mcp_grants WHERE user_id = d) = before_count
        AND NOT EXISTS (SELECT 1 FROM public.mcp_tokens WHERE token_hash = pg_temp.h('live11'));
END
$$;

-- Default profile (D6): a NULL profile is allowed and a missing profile is refused.
DO $$
DECLARE
    e uuid := 'e1e1e1e1-0000-4000-8000-00000000000e';
    g_all uuid;
    g_one uuid;
    g_two uuid;
BEGIN
    SELECT result_grant_id INTO g_all FROM public.create_mcp_grant(e, 'claude', NULL,
        pg_temp.h('e-all'), 'https://cb', 'chal');
    SELECT result_grant_id INTO g_one FROM public.create_mcp_grant(e, 'claude', '22222222-2222-4222-8222-222222222222',
        pg_temp.h('e-one'), 'https://cb', 'chal');
    SELECT result_grant_id INTO g_two FROM public.create_mcp_grant(e, 'claude', '33333333-3333-4333-8333-333333333333',
        pg_temp.h('e-two'), 'https://cb', 'chal');
    INSERT INTO r(name, pass) SELECT 'an all-profiles grant is stored with a null profile',
        (SELECT local_profile_id IS NULL FROM public.mcp_grants WHERE id = g_all);

    -- Deleting profile two removes its grant and leaves the others alone.
    DELETE FROM public.local_profiles WHERE user_id = e AND id = '33333333-3333-4333-8333-333333333333';
    INSERT INTO r(name, pass) SELECT 'deleting a profile removes only its own grant (D6)',
        NOT EXISTS (SELECT 1 FROM public.mcp_grants WHERE id = g_two)
        AND EXISTS (SELECT 1 FROM public.mcp_grants WHERE id = g_all)
        AND EXISTS (SELECT 1 FROM public.mcp_grants WHERE id = g_one);

    BEGIN
        INSERT INTO public.mcp_grants (user_id, client_id, local_profile_id)
        VALUES (e, 'claude', 'no-such-profile');
        INSERT INTO r(name, pass) VALUES ('a grant for an unknown profile is refused', false);
    EXCEPTION WHEN foreign_key_violation THEN
        INSERT INTO r(name, pass) VALUES ('a grant for an unknown profile is refused', true);
    END;
END
$$;

-- D8: a repeat refresh inside the window keeps the first used_at, so repeats
-- cannot extend it. Reuse after the window revokes (covered above).
DO $$
DECLARE
    f uuid := 'e1e1e1e1-0000-4000-8000-00000000000f';
    g uuid;
    s text;
    first_used timestamptz;
BEGIN
    g := pg_temp.new_grant(f, null, 'f1');
    s := public.exchange_mcp_code(pg_temp.h('f1'), 'claude', 'https://cb', 'chal', pg_temp.h('fa1'), pg_temp.h('fr1'));
    UPDATE public.mcp_tokens SET used_at = now() - interval '30 s' WHERE token_hash = pg_temp.h('fr1');
    SELECT used_at INTO first_used FROM public.mcp_tokens WHERE token_hash = pg_temp.h('fr1');
    s := public.refresh_mcp_token(pg_temp.h('fr1'), 'claude', pg_temp.h('fa2'), pg_temp.h('fr2'));
    INSERT INTO r(name, pass) SELECT 'a repeat refresh inside 60 s succeeds and keeps the first used_at',
        s = 'ok' AND (SELECT used_at FROM public.mcp_tokens WHERE token_hash = pg_temp.h('fr1')) = first_used;
END
$$;

-- Cleanup: expired tokens are deleted; a grant with no unexpired token is revoked;
-- a used refresh token that has not expired is kept (reuse stays detectable).
DO $$
DECLARE
    g_dead uuid;
    g_live uuid;
BEGIN
    g_dead := pg_temp.new_grant('e1e1e1e1-0000-4000-8000-00000000000f', null, 'cleanup-dead-code');
    INSERT INTO public.mcp_tokens (token_hash, grant_id, kind, expires_at)
    VALUES (pg_temp.h('dead-refresh'), g_dead, 'refresh', now() - interval '1 s');
    DELETE FROM public.mcp_tokens WHERE grant_id = g_dead AND kind = 'code';

    g_live := pg_temp.new_grant('e1e1e1e1-0000-4000-8000-00000000000f', null, 'cleanup-live-code');
    INSERT INTO public.mcp_tokens (token_hash, grant_id, kind, expires_at, used_at)
    VALUES (pg_temp.h('live-refresh'), g_live, 'refresh', now() + interval '60 days', now() - interval '1 day');

    PERFORM private.cleanup_mcp_connector();

    INSERT INTO r(name, pass) SELECT 'cleanup deletes expired tokens',
        NOT EXISTS (SELECT 1 FROM public.mcp_tokens WHERE token_hash = pg_temp.h('dead-refresh'));
    INSERT INTO r(name, pass) SELECT 'cleanup revokes a grant with no unexpired token',
        (SELECT revoked_at IS NOT NULL FROM public.mcp_grants WHERE id = g_dead);
    INSERT INTO r(name, pass) SELECT 'cleanup keeps a used refresh token until it expires',
        EXISTS (SELECT 1 FROM public.mcp_tokens WHERE token_hash = pg_temp.h('live-refresh'));
    INSERT INTO r(name, pass) SELECT 'cleanup leaves a grant with an unexpired token live',
        (SELECT revoked_at IS NULL FROM public.mcp_grants WHERE id = g_live);
END
$$;

-- revoke_mcp_grant is scoped to the owning user (a foreign grant is not found).
DO $$
DECLARE
    g_own uuid := pg_temp.new_grant('e1e1e1e1-0000-4000-8000-00000000000f', null, 'rev1');
    g_other uuid := pg_temp.new_grant('e1e1e1e1-0000-4000-8000-00000000000c', null, 'rev2');
    res text;
BEGIN
    INSERT INTO r(name, pass) SELECT 'revoking a foreign grant is not found',
        public.revoke_mcp_grant('e1e1e1e1-0000-4000-8000-00000000000f'::uuid, g_other) = 'not_found'
        AND NOT EXISTS (SELECT 1 FROM public.mcp_grants WHERE id = g_other AND revoked_at IS NOT NULL);
    -- Two statements: a subquery in the same statement as the revoke call
    -- reads the snapshot from before it ran.
    res := public.revoke_mcp_grant('e1e1e1e1-0000-4000-8000-00000000000f'::uuid, g_own);
    INSERT INTO r(name, pass) SELECT 'revoking your own grant works',
        res = 'ok'
        AND EXISTS (SELECT 1 FROM public.mcp_grants WHERE id = g_own AND revoked_at IS NOT NULL);
END
$$;

-- A missing (NULL) argument must fail closed. With `<>` the comparison is NULL,
-- IF treats that as false, and tokens are issued without the PKCE proof.
DO $$
DECLARE
    f uuid := 'e1e1e1e1-0000-4000-8000-00000000000f';
    s text;
    i int;
BEGIN
    FOR i IN 1..3 LOOP
        PERFORM pg_temp.new_grant(f, null, 'null' || i);
        s := public.exchange_mcp_code(
            pg_temp.h('null' || i),
            CASE i WHEN 1 THEN NULL ELSE 'claude' END,
            CASE i WHEN 2 THEN NULL ELSE 'https://cb' END,
            CASE i WHEN 3 THEN NULL ELSE 'chal' END,
            pg_temp.h('null-a' || i), pg_temp.h('null-r' || i));
        INSERT INTO r(name, pass) VALUES (
            (ARRAY['missing client', 'missing redirect', 'missing PKCE challenge'])[i] || ' refused, no tokens',
            s = 'invalid' AND NOT EXISTS (SELECT 1 FROM public.mcp_tokens
                WHERE token_hash IN (pg_temp.h('null-a' || i), pg_temp.h('null-r' || i))));
    END LOOP;

    PERFORM pg_temp.new_grant(f, null, 'null4');
    PERFORM public.exchange_mcp_code(pg_temp.h('null4'), 'claude', 'https://cb', 'chal',
        pg_temp.h('null-a4'), pg_temp.h('null-r4'));
    s := public.refresh_mcp_token(pg_temp.h('null-r4'), NULL, pg_temp.h('null-a5'), pg_temp.h('null-r5'));
    INSERT INTO r(name, pass) SELECT 'refresh with a missing client refused, token not used up',
        s = 'invalid'
        AND (SELECT used_at IS NULL FROM public.mcp_tokens WHERE token_hash = pg_temp.h('null-r4'))
        AND NOT EXISTS (SELECT 1 FROM public.mcp_tokens WHERE token_hash = pg_temp.h('null-r5'));
END
$$;

SELECT ok(coalesce(pass, false), name) FROM r WHERE n > 17 ORDER BY n;

-- The daily job. The clean apply has no pg_cron (prod does); install it for this
-- transaction, as scheduler.test.sql does, so the assertion always runs.
SELECT diag('database:mcp-cleanup-cron-job');
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT private.schedule_mcp_jobs();
SELECT private.schedule_mcp_jobs();
SELECT results_eq(
    $$ SELECT jobname::text, schedule::text, command::text FROM cron.job
        WHERE jobname = 'mcp-connector-cleanup' $$,
    $$ VALUES ('mcp-connector-cleanup'::text, '23 3 * * *'::text,
               'SELECT private.cleanup_mcp_connector()'::text) $$,
    'the cleanup job is scheduled exactly once, also after a re-run');

SELECT * FROM finish();
ROLLBACK;
