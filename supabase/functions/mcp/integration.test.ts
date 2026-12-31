import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import postgres from "npm:postgres@3.4.7";
import { localIntegrationEnvironment } from "../_shared/localIntegrationEnvironment.ts";
import { CLAUDE_APPS_CLIENT_ID, CLAUDE_APPS_REDIRECT_URI } from "../_shared/mcpClients.ts";
import { connectorDatabase, readAsGrant } from "../_shared/mcpReadTransaction.ts";
import { generateConnectorToken, pkceS256Challenge, sha256Hex } from "../_shared/mcpTokens.ts";
import { handleRequest as handleGrants } from "../mcp-grants/index.ts";
import { handleRequest as handleMcp, toolGuard } from "./index.ts";

/**
 * Real-SQL tests for the Claude connector (#1558): the consent, token, tool and
 * revoke path against the full local schema, and the served functions over HTTP.
 */

const VERIFIER = "v".repeat(43);
const PUBLIC_URL = "https://abcd.supabase.co";
const RESOURCE = `${PUBLIC_URL}/functions/v1/mcp`;

interface Fixture {
  admin: SupabaseClient;
  ownerId: string;
  otherId: string;
  ownerJwt: string;
  /** Owner sessions by role; `other` belongs to the second user. */
  sessions: Record<"p1" | "twinA" | "twinB" | "unlinked" | "other", string>;
}

async function must(label: string, work: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await work;
  if (error) throw new Error(`${label}: ${error.message}`);
}

async function withFixture(run: (fixture: Fixture) => Promise<void>): Promise<void> {
  assert(localIntegrationEnvironment);
  const { url, anonKey, serviceRoleKey } = localIntegrationEnvironment;
  const auth = { persistSession: false, autoRefreshToken: false };
  const admin = createClient(url, serviceRoleKey, { auth });
  const suffix = crypto.randomUUID();
  const password = crypto.randomUUID();
  const ids: string[] = [];
  try {
    for (const role of ["owner", "other"]) {
      const created = await admin.auth.admin.createUser({
        email: `mcp-${role}-${suffix}@example.invalid`,
        password,
        email_confirm: true,
      });
      if (created.error || !created.data.user) throw new Error(`${role} user creation failed`);
      ids.push(created.data.user.id);
    }
    const [ownerId, otherId] = ids;
    const signedIn = await createClient(url, anonKey, { auth }).auth.signInWithPassword({
      email: `mcp-owner-${suffix}@example.invalid`,
      password,
    });
    if (signedIn.error || !signedIn.data.session) throw new Error("owner sign-in failed");

    await must("subscription", admin.from("subscriptions").upsert({
      user_id: ownerId, tier: "FLAME", status: "active", current_period_end: "2099-01-01T00:00:00Z",
    }, { onConflict: "user_id" }));
    await must("profiles", admin.from("local_profiles").upsert([
      { user_id: ownerId, id: "default", name: "Main" },
      { user_id: ownerId, id: "p1", name: "Second" },
    ], { onConflict: "user_id,id" }));

    const sessions = {
      p1: crypto.randomUUID(),
      twinA: crypto.randomUUID(),
      twinB: crypto.randomUUID(),
      unlinked: crypto.randomUUID(),
      other: crypto.randomUUID(),
    };
    await must("sessions", admin.from("workout_sessions").insert([
      { id: sessions.p1, user_id: ownerId, local_profile_id: "p1", started_at: "2026-12-01T10:00:00Z", total_volume: 812.5 },
      // One microsecond apart: the driver rounds both to the same millisecond.
      { id: sessions.twinA, user_id: ownerId, local_profile_id: "default", started_at: "2026-12-02T10:00:00.000001Z", total_volume: 0 },
      { id: sessions.twinB, user_id: ownerId, local_profile_id: "default", started_at: "2026-12-02T10:00:00.000002Z", total_volume: 0 },
      { id: sessions.unlinked, user_id: ownerId, local_profile_id: null, started_at: "2026-12-03T10:00:00Z", total_volume: 0 },
      { id: sessions.other, user_id: otherId, local_profile_id: null, started_at: "2026-12-04T10:00:00Z", total_volume: 0 },
    ]));
    const exerciseId = crypto.randomUUID();
    const setId = crypto.randomUUID();
    await must("exercise", admin.from("exercises").insert({
      id: exerciseId, session_id: sessions.p1, user_id: ownerId, name: "Bench Press",
    }));
    await must("set", admin.from("sets").insert({
      id: setId, exercise_id: exerciseId, user_id: ownerId, set_number: 1, actual_reps: 8, weight_kg: 42.5, rpe: 8.5,
    }));
    await must("rep", admin.from("rep_summaries").insert({
      set_id: setId, user_id: ownerId, rep_number: 1, mean_force_n: 410.25, mean_velocity_mps: 0.5,
    }));
    const routineId = crypto.randomUUID();
    await must("routine", admin.from("routines").insert({ id: routineId, user_id: ownerId, name: "Push" }));
    await must("routine exercise", admin.from("routine_exercises").insert({
      routine_id: routineId, name: "Bench Press", weight: 40.5,
    }));
    await must("record", admin.from("personal_records").insert({
      user_id: ownerId, exercise_name: "Bench Press", value: 101.5, weight_kg: 42.5,
    }));

    await run({ admin, ownerId, otherId, ownerJwt: signedIn.data.session.access_token, sessions });
  } finally {
    if (ids.length) await admin.from("rate_limit_tracking").delete().in("user_id", ids);
    for (const id of ids) await admin.auth.admin.deleteUser(id);
  }
}

function database() {
  assert(localIntegrationEnvironment?.dbUrl, "SUPABASE_DB_URL is required");
  return connectorDatabase(localIntegrationEnvironment.dbUrl);
}

function deps(admin: SupabaseClient, available: () => boolean = () => true) {
  return {
    admin: () => admin,
    sql: () => database(),
    env: (name: string) => (name === "SUPABASE_PUBLIC_URL" ? PUBLIC_URL : undefined),
    now: () => new Date(),
    accessFor: available,
  };
}

async function grants(fixture: Fixture, body: Record<string, unknown>, available?: () => boolean) {
  const response = await handleGrants(
    new Request("https://x.test/mcp-grants", {
      method: "POST",
      headers: { authorization: `Bearer ${fixture.ownerJwt}` },
      body: JSON.stringify(body),
    }),
    deps(fixture.admin, available),
  );
  return { status: response.status, body: await response.json() };
}

async function approve(fixture: Fixture, choice: Record<string, unknown>): Promise<string> {
  const { status, body } = await grants(fixture, {
    action: "approve",
    client_id: CLAUDE_APPS_CLIENT_ID,
    redirect_uri: CLAUDE_APPS_REDIRECT_URI,
    code_challenge: await pkceS256Challenge(VERIFIER),
    code_challenge_method: "S256",
    resource: RESOURCE,
    state: "s1",
    ...choice,
  });
  assertEquals(status, 200, JSON.stringify(body));
  const redirect = new URL(body.redirect_to);
  assertEquals(redirect.searchParams.get("state"), "s1");
  assertEquals(redirect.searchParams.get("iss"), "https://phoenix-portal.com");
  return redirect.searchParams.get("code")!;
}

async function token(fixture: Fixture, form: Record<string, string>, available?: () => boolean) {
  const response = await handleMcp(
    new Request("https://x.test/mcp/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: CLAUDE_APPS_CLIENT_ID, ...form }),
    }),
    deps(fixture.admin, available),
  );
  return { status: response.status, body: await response.json() };
}

const codeForm = (code: string, verifier = VERIFIER) => ({
  grant_type: "authorization_code",
  code,
  redirect_uri: CLAUDE_APPS_REDIRECT_URI,
  code_verifier: verifier,
});

async function connect(fixture: Fixture, choice: Record<string, unknown>) {
  const { status, body } = await token(fixture, codeForm(await approve(fixture, choice)));
  assertEquals(status, 200, JSON.stringify(body));
  return body as { access_token: string; refresh_token: string };
}

function rpcRequest(url: string, accessToken: string, method: string, params: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

/** The MCP package answers with plain JSON or, for older protocol versions, one SSE message. */
function rpcResult(text: string) {
  const data = text.split("\n").find((line) => line.startsWith("data: {"));
  const message = JSON.parse(data ? data.slice("data: ".length) : text);
  assert(message.result, text);
  return message.result;
}

async function callTool(
  fixture: Fixture,
  accessToken: string,
  name: string,
  args: Record<string, unknown> = {},
  available?: () => boolean,
) {
  const response = await handleMcp(
    rpcRequest("https://x.test/mcp", accessToken, "tools/call", { name, arguments: args }),
    deps(fixture.admin, available),
  );
  const text = await response.text();
  assertEquals(response.status, 200, text);
  const result = rpcResult(text);
  const content = result.content[0].text as string;
  return { isError: result.isError === true, text: content, data: result.isError ? null : JSON.parse(content) };
}

const workoutIds = (data: { workouts: { id: string }[] }) => data.workouts.map((workout) => workout.id);

Deno.test({
  name: "integration: mcp connect, read all six tools, refresh and disconnect",
  ignore: localIntegrationEnvironment === null,
  sanitizeOps: false,
  sanitizeResources: false,
  fn: () =>
    withFixture(async (fixture) => {
      const { sessions } = fixture;
      const missing = await grants(fixture, {
        action: "approve",
        client_id: CLAUDE_APPS_CLIENT_ID,
        redirect_uri: CLAUDE_APPS_REDIRECT_URI,
        code_challenge: await pkceS256Challenge(VERIFIER),
        code_challenge_method: "S256",
        resource: RESOURCE,
      });
      assertEquals([missing.status, missing.body.error], [400, "profile_choice_required"]);

      const tokens = await connect(fixture, { local_profile_id: null });
      const access = tokens.access_token;

      const profiles = await callTool(fixture, access, "list_profiles");
      assertEquals(profiles.data.profiles.map((row: { id: string }) => row.id).sort(), ["default", "p1"]);

      const all = await callTool(fixture, access, "list_workouts");
      assertEquals(workoutIds(all.data), [sessions.unlinked, sessions.twinB, sessions.twinA, sessions.p1]);
      assertEquals(all.data.workouts[3].total_volume_per_cable_kg, 812.5);

      // One at a time: workouts a microsecond apart are neither skipped nor repeated.
      const paged: string[] = [];
      let cursor: string | null = null;
      do {
        const page: { data: { workouts: { id: string }[]; next_cursor: string | null } } = await callTool(
          fixture, access, "list_workouts", { limit: 1, ...(cursor ? { cursor } : {}) },
        );
        paged.push(...workoutIds(page.data));
        cursor = page.data.next_cursor;
      } while (cursor && paged.length < 10);
      assertEquals(paged, workoutIds(all.data));

      const filtered = await callTool(fixture, access, "list_workouts", { exercise_name: "bench" });
      assertEquals(workoutIds(filtered.data), [sessions.p1]);

      // NUMERIC columns arrive as numbers; another user's workout is only "missing".
      const detail = await callTool(fixture, access, "get_workouts", {
        workout_ids: [sessions.p1, sessions.other],
        include_rep_detail: true,
      });
      assertEquals(detail.data.missing_workout_ids, [sessions.other]);
      const set = detail.data.workouts[0].exercises[0].sets[0];
      assertEquals([set.weight_per_cable_kg, set.rpe, set.reps[0].mean_force_n], [42.5, 8.5, 410.25]);

      const records = await callTool(fixture, access, "list_personal_records");
      assertEquals([records.data.records[0].value, records.data.records[0].weight_per_cable_kg], [101.5, 42.5]);
      const routines = await callTool(fixture, access, "list_routines");
      assertEquals(routines.data.routines[0].exercises[0].weight_per_cable_kg, 40.5);
      // The shared library has rows; none of them is this user's.
      assertEquals((await callTool(fixture, access, "list_custom_exercises")).data.exercises, []);

      const badDate = await callTool(fixture, access, "list_workouts", { from: "2026-02-31" });
      assertEquals([badDate.isError, badDate.text], [true, "from and to must be real dates (YYYY-MM-DD)."]);

      const refreshed = await token(fixture, { grant_type: "refresh_token", refresh_token: tokens.refresh_token });
      assertEquals(refreshed.status, 200);
      assertEquals((await callTool(fixture, refreshed.body.access_token, "list_profiles")).isError, false);

      const status = await grants(fixture, { action: "status" });
      assertEquals(status.body.connections.length, 1);
      const grantId = status.body.connections[0].id;
      // Disconnect works while switched off, and stops every token at once.
      assertEquals((await grants(fixture, { action: "revoke", grant_id: grantId }, () => false)).status, 200);
      for (const revoked of [access, refreshed.body.access_token]) {
        const response = await handleMcp(rpcRequest("https://x.test/mcp", revoked, "tools/list", {}), deps(fixture.admin));
        assertEquals(response.status, 401);
        await response.body?.cancel();
      }
      const dead = await token(fixture, { grant_type: "refresh_token", refresh_token: refreshed.body.refresh_token });
      assertEquals([dead.status, dead.body.error], [400, "invalid_grant"]);
    }),
});

Deno.test({
  name: "integration: mcp profile scope, including unlinked workouts for the default profile only",
  ignore: localIntegrationEnvironment === null,
  sanitizeOps: false,
  sanitizeResources: false,
  fn: () =>
    withFixture(async (fixture) => {
      const { sessions } = fixture;
      const p1 = (await connect(fixture, { local_profile_id: "p1" })).access_token;
      assertEquals(workoutIds((await callTool(fixture, p1, "list_workouts")).data), [sessions.p1]);
      // Neither the filter nor a known id reaches outside the granted profile.
      assertEquals(workoutIds((await callTool(fixture, p1, "list_workouts", { profile_id: "default" })).data), []);
      const outside = await callTool(fixture, p1, "get_workouts", { workout_ids: [sessions.twinA, sessions.unlinked] });
      assertEquals([outside.data.workouts.length, outside.data.missing_workout_ids.length], [0, 2]);
      assertEquals((await callTool(fixture, p1, "list_routines")).data.routines, []);

      const main = (await connect(fixture, { local_profile_id: "default" })).access_token;
      assertEquals(
        workoutIds((await callTool(fixture, main, "list_workouts")).data),
        [sessions.unlinked, sessions.twinB, sessions.twinA],
      );
    }),
});

Deno.test({
  name: "integration: mcp reads are read only and keep row level security",
  ignore: localIntegrationEnvironment === null,
  sanitizeOps: false,
  sanitizeResources: false,
  fn: () =>
    withFixture(async (fixture) => {
      const grant = { user_id: fixture.ownerId };
      const rows = await readAsGrant(database(), grant, (tx) =>
        tx<{ user_id: string }[]>`select distinct user_id::text as user_id from public.workout_sessions`);
      assertEquals(rows.map((row) => row.user_id), [fixture.ownerId]);
      const write = await assertRejects(() =>
        readAsGrant(database(), grant, (tx) => tx`update public.workout_sessions set name = 'x'`)
      ) as postgres.PostgresError;
      assertEquals(write.code, "25006");
      const tokens = await assertRejects(() =>
        readAsGrant(database(), grant, (tx) => tx`select 1 from public.mcp_tokens`)
      ) as postgres.PostgresError;
      assertEquals(tokens.code, "42501");
    }),
});

Deno.test({
  name: "integration: mcp plan lapse, billing failure and switch refuse data but keep the connection",
  ignore: localIntegrationEnvironment === null,
  sanitizeOps: false,
  sanitizeResources: false,
  fn: () =>
    withFixture(async (fixture) => {
      const { admin, ownerId } = fixture;
      const pending = await approve(fixture, { local_profile_id: null });
      const refused = await token(fixture, codeForm(pending), () => false);
      assertEquals([refused.status, refused.body.error], [503, "temporarily_unavailable"]);
      const exchanged = await token(fixture, codeForm(pending));
      assertEquals(exchanged.status, 200, "a code refused while off is still usable");

      const off = await callTool(fixture, exchanged.body.access_token, "list_workouts", {}, () => false);
      assertEquals(off.isError, true);

      await must("lapse", admin.from("subscriptions").update({ tier: "FREE" }).eq("user_id", ownerId));
      const lapsed = await callTool(fixture, exchanged.body.access_token, "list_workouts");
      assertEquals([lapsed.isError, lapsed.text.startsWith("A Flame plan is needed")], [true, true]);
      const renewed = await token(
        fixture,
        { grant_type: "refresh_token", refresh_token: exchanged.body.refresh_token },
        () => false,
      );
      assertEquals(renewed.status, 200, "refresh works below Flame and while off");
      await must("renew", admin.from("subscriptions").update({ tier: "FLAME" }).eq("user_id", ownerId));
      assertEquals((await callTool(fixture, renewed.body.access_token, "list_workouts")).isError, false);

      const broken = {
        from: () => ({
          select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: { message: "down" } }) }) }),
        }),
      } as unknown as SupabaseClient;
      assertEquals(
        await toolGuard(broken, ownerId, () => true),
        "Billing status is unavailable right now. Try again shortly.",
      );

      const answers: (string | null)[] = [];
      for (let i = 0; i < 61; i += 1) answers.push(await toolGuard(admin, ownerId, () => true));
      assertEquals(answers.at(-1), "Too many requests. Try again in a minute.");
    }),
});

Deno.test({
  name: "integration: mcp simultaneous use of one code gives one connection, then revokes it",
  ignore: localIntegrationEnvironment === null,
  sanitizeOps: false,
  sanitizeResources: false,
  fn: () =>
    withFixture(async (fixture) => {
      for (let round = 0; round < 10; round += 1) {
        const code = await approve(fixture, { local_profile_id: null });
        const results = await Promise.all([token(fixture, codeForm(code)), token(fixture, codeForm(code))]);
        assertEquals(results.map((result) => result.status).sort(), [200, 400], `round ${round}`);
        const winner = results.find((result) => result.status === 200)!;
        const response = await handleMcp(
          rpcRequest("https://x.test/mcp", winner.body.access_token, "tools/list", {}),
          deps(fixture.admin),
        );
        await response.body?.cancel();
        assertEquals(response.status, 401, `round ${round}: reuse revokes the grant`);
      }
      const code = await approve(fixture, { local_profile_id: null });
      const wrong = await token(fixture, codeForm(code, "w".repeat(43)));
      assertEquals([wrong.status, wrong.body.error], [400, "invalid_grant"]);
    }),
});

Deno.test({
  name: "integration: mcp served over HTTP on the Edge runtime, and its token opens nothing else",
  ignore: localIntegrationEnvironment === null,
  sanitizeOps: false,
  sanitizeResources: false,
  fn: () =>
    withFixture(async (fixture) => {
      assert(localIntegrationEnvironment);
      const { url, anonKey } = localIntegrationEnvironment;
      const endpoint = `${url}/functions/v1/mcp`;
      const code = generateConnectorToken();
      await must("grant", fixture.admin.rpc("create_mcp_grant", {
        p_user_id: fixture.ownerId,
        p_client_id: CLAUDE_APPS_CLIENT_ID,
        p_local_profile_id: null,
        p_code_hash: await sha256Hex(code),
        p_redirect_uri: CLAUDE_APPS_REDIRECT_URI,
        p_code_challenge: await pkceS256Challenge(VERIFIER),
      }));
      // The served function is switched off, so its token route must refuse this code.
      const served = await fetch(`${endpoint}/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: CLAUDE_APPS_CLIENT_ID, ...codeForm(code) }),
      });
      assertEquals([served.status, (await served.json()).error], [503, "temporarily_unavailable"]);
      const { access_token: access } = (await token(fixture, codeForm(code))).body;

      const anonymous = await fetch(endpoint, { method: "POST", body: "{}" });
      await anonymous.body?.cancel();
      assertEquals(anonymous.status, 401);
      assert(anonymous.headers.get("www-authenticate")?.includes("/functions/v1/mcp/oauth-protected-resource"));

      for (const version of ["2025-03-26", "2025-06-18", "2025-11-25"]) {
        const request = rpcRequest(endpoint, access, "initialize", {
          protocolVersion: version,
          capabilities: {},
          clientInfo: { name: "integration-test", version: "1" },
        });
        request.headers.delete("mcp-protocol-version");
        const response = await fetch(request);
        const text = await response.text();
        assertEquals(response.status, 200, text);
        assertEquals(rpcResult(text).protocolVersion, version);
      }
      const listed = rpcResult(await (await fetch(rpcRequest(endpoint, access, "tools/list", {}))).text());
      assertEquals(listed.tools.map((tool: { name: string }) => tool.name).sort(), [
        "get_workouts", "list_custom_exercises", "list_personal_records", "list_profiles", "list_routines", "list_workouts",
      ]);
      assert(listed.tools.every((tool: { annotations: { readOnlyHint: boolean } }) => tool.annotations.readOnlyHint));
      const call = rpcResult(
        await (await fetch(rpcRequest(endpoint, access, "tools/call", { name: "list_workouts", arguments: {} }))).text(),
      );
      assertEquals(call.isError, true, "switched off: no data");

      const headers = { authorization: `Bearer ${access}`, apikey: anonKey, "content-type": "application/json" };
      const targets: [string, RequestInit][] = [
        [`${url}/rest/v1/workout_sessions?select=id`, { headers }],
        ...["delete-account", "paddle-cancel-subscription", "mobile-sync-push", "mcp-grants"].map(
          (name): [string, RequestInit] => [`${url}/functions/v1/${name}`, { method: "POST", headers, body: "{}" }],
        ),
      ];
      for (const [target, init] of targets) {
        const response = await fetch(target, init);
        await response.body?.cancel();
        assertEquals(response.status, 401, target);
      }
    }),
});
