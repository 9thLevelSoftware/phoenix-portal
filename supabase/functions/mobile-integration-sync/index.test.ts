import { assert, assertEquals } from "jsr:@std/assert@1";
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { createMobileIntegrationSyncHandler } from "./index.ts";
import { FakeDb, fakeClient } from "../_shared/testing/fakeSupabase.ts";

const USER_ID = "11111111-1111-4111-8111-111111111111";

type Call =
  | { kind: "from"; table: string; op: string }
  | { kind: "rpc"; name: string; args: Record<string, unknown> }
  | { kind: "fetch"; url: string };

interface State {
  calls: Call[];
  disconnectError: { code?: string; message: string } | null;
}

function fakeAdmin(state: State): SupabaseClient {
  const client = {
    from(table: string) {
      const chain = (op: string) => () => {
        state.calls.push({ kind: "from", table, op });
        const query = {
          eq: () => query,
          select: () => query,
          maybeSingle: () => Promise.resolve({ data: null, error: null }),
          single: () => Promise.resolve({ data: null, error: null }),
          then: (resolve: (v: { data: null; error: null }) => unknown) =>
            Promise.resolve({ data: null, error: null }).then(resolve),
        };
        return query;
      };
      return {
        select: chain("select"),
        delete: chain("delete"),
        update: chain("update"),
        upsert: chain("upsert"),
        insert: chain("insert"),
      };
    },
    rpc(name: string, args: Record<string, unknown>) {
      state.calls.push({ kind: "rpc", name, args });
      if (name === "disconnect_integration") {
        return Promise.resolve({ data: null, error: state.disconnectError });
      }
      return Promise.resolve({
        data: [{ allowed: true, remaining: 4, retry_after_seconds: null }],
        error: null,
      });
    },
  };
  return client as unknown as SupabaseClient;
}

function handlerFor(state: State) {
  return createMobileIntegrationSyncHandler({
    createAuthClient: () => ({
      auth: { getUser: () => Promise.resolve({ data: { user: { id: USER_ID } } }) },
    }),
    createAdminClient: () => fakeAdmin(state),
    revoke: {
      fetch: ((input: string | URL | Request) => {
        state.calls.push({ kind: "fetch", url: String(input) });
        return Promise.resolve(new Response("{}", { status: 200 }));
      }) as typeof fetch,
      fitbitClientId: undefined,
      fitbitClientSecret: undefined,
      stravaClientId: undefined,
      stravaClientSecret: undefined,
      garminConsumerKey: undefined,
      garminConsumerSecret: undefined,
    },
  });
}

function post(body: unknown): Request {
  return new Request("http://localhost/functions/v1/mobile-integration-sync", {
    method: "POST",
    headers: { Authorization: "Bearer user-jwt", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function silenced<T>(run: () => Promise<T>): Promise<T> {
  const original = { log: console.log, warn: console.warn, error: console.error };
  console.log = () => {};
  console.warn = () => {};
  console.error = () => {};
  try {
    return await run();
  } finally {
    Object.assign(console, original);
  }
}

const isDisconnectRpc = (call: Call) => call.kind === "rpc" && call.name === "disconnect_integration";

Deno.test("mobile-integration-sync: disconnect calls disconnect_integration and writes no table directly", async () => {
  for (const provider of ["hevy", "liftosaur"]) {
    const state: State = { calls: [], disconnectError: null };
    const res = await silenced(() => handlerFor(state)(post({ provider, action: "disconnect" })));
    assertEquals(res.status, 200, provider);
    assertEquals(await res.json(), { status: "disconnected" });

    const rpc = state.calls.find(isDisconnectRpc) as Extract<Call, { kind: "rpc" }> | undefined;
    assert(rpc, `${provider}: disconnect_integration called`);
    assertEquals(rpc.args.p_user_id, USER_ID);
    assertEquals(rpc.args.p_provider, provider);
    // The old non-atomic Promise.all wrote oauth_tokens and user_integrations
    // directly; now the RPC does both in one transaction.
    assertEquals(state.calls.filter((c) => c.kind === "from"), [], `${provider}: no direct table access`);
    // API-key providers have no server-side grant to revoke.
    assertEquals(state.calls.filter((c) => c.kind === "fetch"), []);
  }
});

Deno.test("mobile-integration-sync: a disconnect RPC error returns 500, not 'disconnected'", async () => {
  const state: State = { calls: [], disconnectError: { code: "XX000", message: "internal db detail" } };
  const res = await silenced(() => handlerFor(state)(post({ provider: "hevy", action: "disconnect" })));
  assertEquals(res.status, 500);
  const body = await res.json();
  assertEquals(body.status, "error");
  assert(!JSON.stringify(body).includes("internal db detail"), "DB detail not echoed");
  assert(state.calls.some(isDisconnectRpc));
});

Deno.test("mobile-integration-sync: disconnect is not subscription gated", async () => {
  const state: State = { calls: [], disconnectError: null };
  const res = await silenced(() => handlerFor(state)(post({ provider: "hevy", action: "disconnect" })));
  assertEquals(res.status, 200);
  assertEquals(state.calls.filter((c) => c.kind === "from" && c.table === "subscriptions"), []);
});

// ---------------------------------------------------------------------------
// Imports (F-020 / #204): shared Liftosaur fetcher + resumable backfill, and a
// Hevy backfill that never truncates silently. In-process DB double, fake
// providers; no real provider calls.
// ---------------------------------------------------------------------------

const NOW_MS = Date.parse("2026-09-19T12:00:00.000Z");

function importDb(provider: string, lastSyncAt: string | null = null): FakeDb {
  return new FakeDb({
    subscriptions: [{
      user_id: USER_ID,
      tier: "FLAME",
      status: "active",
      current_period_end: "2099-01-01T00:00:00.000Z",
    }],
    oauth_tokens: [{ user_id: USER_ID, provider, api_key: "plain-api-key" }],
    user_integrations: [{ user_id: USER_ID, provider, status: "connected", last_sync_at: lastSyncAt }],
    external_activities: [],
  });
}

function importHandler(db: FakeDb, fetchImpl: typeof fetch, now: () => Date = () => new Date(NOW_MS)) {
  return createMobileIntegrationSyncHandler({
    createAuthClient: () => ({
      auth: { getUser: () => Promise.resolve({ data: { user: { id: USER_ID } } }) },
    }),
    // deno-lint-ignore no-explicit-any
    createAdminClient: () => fakeClient(db, null, now) as any,
    revoke: {
      fetch: (() => Promise.reject(new Error("no revoke expected"))) as typeof fetch,
      fitbitClientId: undefined,
      fitbitClientSecret: undefined,
      stravaClientId: undefined,
      stravaClientSecret: undefined,
      garminConsumerKey: undefined,
      garminConsumerSecret: undefined,
    },
    fetch: fetchImpl,
    now,
  });
}

/** Liftosaur /history, newest first, honouring endDate (exclusive) and cursor. */
function liftosaurApi(records: Array<{ id: number; at: number | null }>): typeof fetch {
  return ((input: string | URL | Request) => {
    const url = new URL(String(input));
    const end = url.searchParams.get("endDate");
    const window = records.filter((r) => end === null || (r.at !== null && r.at < Date.parse(end)));
    const cursor = Number(url.searchParams.get("cursor") ?? 0);
    const page = window.slice(cursor, cursor + 200).map((r) => ({
      id: r.id,
      text: `${r.at === null ? "" : `${new Date(r.at).toISOString()} / `}program: "P" / duration: 60s`,
    }));
    const next = cursor + page.length;
    return Promise.resolve(Response.json({
      data: { records: page, hasMore: next < window.length, nextCursor: next },
    }));
  }) as typeof fetch;
}

/**
 * Liftosaur /history, OLDEST FIRST (not the documented order), honouring
 * startDate / endDate (exclusive) and cursor. Undated records appear in every
 * window: they have no date to filter on and must never be re-dated.
 */
function ascendingLiftosaurApi(records: Array<{ id: number; at: number | null }>) {
  const requests: URL[] = [];
  const fake = ((input: string | URL | Request) => {
    const url = new URL(String(input));
    requests.push(url);
    const end = url.searchParams.get("endDate");
    const start = url.searchParams.get("startDate");
    const window = records.filter((r) =>
      (end === null || r.at === null || r.at < Date.parse(end)) &&
      (start === null || r.at === null || r.at >= Date.parse(start))
    );
    const cursor = Number(url.searchParams.get("cursor") ?? 0);
    const page = window.slice(cursor, cursor + 200).map((r) => ({
      id: r.id,
      text: `${r.at === null ? "" : `${new Date(r.at).toISOString()} / `}program: "P" / duration: 60s`,
    }));
    const next = cursor + page.length;
    return Promise.resolve(Response.json({
      data: { records: page, hasMore: next < window.length, nextCursor: next },
    }));
  }) as typeof fetch;
  return { fetch: fake, requests };
}

Deno.test("mobile-integration-sync: a Liftosaur history over one run's budget continues on the next sync, never silently truncated", async () => {
  const db = importDb("liftosaur");
  const newest = Date.parse("2026-09-01T00:00:00.000Z");
  const api = liftosaurApi(Array.from({ length: 2500 }, (_, i) => ({ id: i + 1, at: newest - i * 60_000 })));
  const handler = importHandler(db, api);

  const first = await silenced(() => handler(post({ provider: "liftosaur", action: "sync" })));
  assertEquals(first.status, 200, await first.clone().text());
  const firstBody = await first.json();
  assertEquals([firstBody.status, firstBody.truncated, firstBody.continuing], ["synced", true, true]);
  assertEquals(firstBody.activities.length, 2000);
  let [integration] = db.rows("user_integrations");
  assertEquals(integration.last_sync_at, null, "the watermark waits for the whole chain");
  assertEquals(typeof integration.backfill_before, "string");

  const second = await silenced(() => handler(post({ provider: "liftosaur", action: "sync" })));
  assertEquals(second.status, 200, await second.clone().text());
  const secondBody = await second.json();
  assertEquals([secondBody.status, secondBody.truncated], ["synced", undefined]);
  assertEquals(db.rows("external_activities").length, 2500);
  [integration] = db.rows("user_integrations");
  assertEquals(integration.last_sync_at, new Date(NOW_MS).toISOString());
  assertEquals(integration.backfill_before, null);
  // external_activities.synced_at is the server's pull cursor (NF-10).
  assert(db.rows("external_activities").every((row) => typeof row.synced_at === "string"));
});

Deno.test("mobile-integration-sync: an ascending Liftosaur connect reports resumeAt and the next sync completes the union (#204)", async () => {
  // Connect then sync through the real handler, like the app does: connect is
  // HTTP 200 with `truncated` + `resumeAt` (a client sync follows; there is no
  // portal queue row here), and losing the saved resume state must be visible.
  const db = importDb("liftosaur");
  const base = Date.parse("2026-01-01T00:00:00.000Z");
  const day = 24 * 60 * 60 * 1000;
  // One undated record up front, then 2,201 dated records oldest first.
  const records = [
    { id: 1, at: null },
    ...Array.from({ length: 2201 }, (_, i) => ({ id: i + 2, at: base + i * day })),
  ];
  const api = ascendingLiftosaurApi(records);
  const resumeAt = new Date(base + 1998 * day).toISOString();
  let clock = NOW_MS;
  const handler = importHandler(db, api.fetch, () => new Date(clock));

  const first = await silenced(() => handler(post({ provider: "liftosaur", action: "connect", apiKey: "plain-api-key" })));
  assertEquals(first.status, 200, await first.clone().text());
  const firstBody = await first.json();
  assertEquals([firstBody.status, firstBody.truncated, firstBody.continuing], ["connected", true, false]);
  assertEquals(firstBody.resumeAt, resumeAt);
  assertEquals(firstBody.activities.length, 2000, "the partial DTO is what this run read");
  let [integration] = db.rows("user_integrations");
  assertEquals(integration.last_sync_at, resumeAt, "the resume point must be persisted, not just reported");
  assertEquals(
    [integration.backfill_before, integration.backfill_after, integration.backfill_started_at],
    [null, null, null],
  );
  const undatedRow = db.rows("external_activities").find((row) => row.external_id === "liftosaur-1");
  assert(undatedRow);
  const undatedStart = undatedRow.started_at as string;
  assertEquals(undatedStart, new Date(NOW_MS).toISOString());

  // The follow-up is a client `sync` (manual), which reads from the saved
  // watermark's window and completes the unique union.
  clock += 3 * 60 * 60 * 1000;
  const second = await silenced(() => handler(post({ provider: "liftosaur", action: "sync" })));
  assertEquals(second.status, 200, await second.clone().text());
  const secondBody = await second.json();
  assertEquals([secondBody.status, secondBody.truncated], ["synced", undefined]);
  assertEquals(
    api.requests.at(-1)!.searchParams.get("startDate"),
    new Date(Date.parse(resumeAt) - 72 * 60 * 60 * 1000).toISOString(),
    "the next sync reads from the saved resume point's window",
  );
  assertEquals(db.rows("external_activities").length, 2202);
  [integration] = db.rows("user_integrations");
  assert(typeof integration.last_sync_at === "string", "the completed read advances the watermark");
  assert(db.rows("external_activities").every((row) => typeof row.synced_at === "string"));

  // The undated record keeps its stored date in the store and in the DTO.
  const undatedDto = (secondBody.activities as Array<{ externalId: string; startedAt: string }>)
    .find((a) => a.externalId === "liftosaur-1");
  assert(undatedDto);
  assertEquals(undatedDto.startedAt, undatedStart, "never re-dated to this run's clock");
  assertEquals(db.rows("external_activities").find((row) => row.external_id === "liftosaur-1")!.started_at, undatedStart);
});

Deno.test("mobile-integration-sync: an undated Liftosaur record keeps and reports one stored date across syncs", async () => {
  const db = importDb("liftosaur");
  const api = liftosaurApi([{ id: 7, at: null }]);
  let clock = NOW_MS;
  const handler = importHandler(db, api, () => new Date(clock));

  const first = await silenced(() => handler(post({ provider: "liftosaur", action: "sync" })));
  assertEquals(first.status, 200, await first.clone().text());
  const firstStart = (await first.json()).activities[0].startedAt;
  assertEquals(firstStart, new Date(NOW_MS).toISOString());

  clock += 3 * 60 * 60 * 1000;
  const second = await silenced(() => handler(post({ provider: "liftosaur", action: "sync" })));
  assertEquals(second.status, 200, await second.clone().text());
  assertEquals((await second.json()).activities[0].startedAt, firstStart, "never re-dated to now");
  assertEquals(db.rows("external_activities")[0].started_at, firstStart);
});

Deno.test("mobile-integration-sync: a failed stored-date lookup fails the sync instead of reporting a new date", async () => {
  const db = importDb("liftosaur");
  // Every read of stored dates fails: the batched refresh falls back to
  // per-row updates, and the DTO lookup cannot report the stored date.
  const from = db.from.bind(db);
  db.from = (table: string) => {
    const query = from(table);
    if (table === "external_activities") {
      const select = query.select.bind(query);
      query.select = (columns?: string) => {
        if (columns !== "external_id, started_at") return select(columns);
        const failed = {
          eq: () => failed,
          in: () => failed,
          then: (resolve: (value: unknown) => unknown) =>
            Promise.resolve({ data: null, error: { message: "read failed" } }).then(resolve),
        };
        // deno-lint-ignore no-explicit-any
        return failed as any;
      };
    }
    return query;
  };
  const handler = importHandler(db, liftosaurApi([{ id: 7, at: null }]));

  const res = await silenced(() => handler(post({ provider: "liftosaur", action: "sync" })));
  assertEquals(res.status, 500, await res.clone().text());
  assertEquals(db.rows("external_activities").length, 1, "the row itself is stored");
  const [integration] = db.rows("user_integrations");
  assertEquals(integration.last_sync_at, null, "nothing advances");
});

for (const [label, count, column] of [
  ["cursor", 2500, "backfill_before"],
  ["watermark", 3, "last_sync_at"],
] as const) {
  Deno.test(`mobile-integration-sync: a failed Liftosaur ${label} save fails the sync`, async () => {
    const db = importDb("liftosaur");
    const from = db.from.bind(db);
    db.from = (table: string) => {
      const query = from(table);
      if (table === "user_integrations") {
        const update = query.update.bind(query);
        query.update = (patch: Record<string, unknown>) => {
          if (!(column in patch)) return update(patch);
          const failed = {
            eq: () => failed,
            then: (resolve: (value: unknown) => unknown) =>
              Promise.resolve({ data: null, error: { message: "write failed" } }).then(resolve),
          };
          // deno-lint-ignore no-explicit-any
          return failed as any;
        };
      }
      return query;
    };
    const newest = Date.parse("2026-09-01T00:00:00.000Z");
    const api = liftosaurApi(Array.from({ length: count }, (_, i) => ({ id: i + 1, at: newest - i * 60_000 })));
    const res = await silenced(() => importHandler(db, api)(post({ provider: "liftosaur", action: "sync" })));
    assertEquals(res.status, 500, await res.clone().text());
    assertEquals((await res.json()).status, "error");
  });
}

Deno.test("mobile-integration-sync: a Hevy backfill past its page budget is stored, reported, and never advances the watermark", async () => {
  const db = importDb("hevy", "2026-09-01T00:00:00.000Z");
  const hevy = ((input: string | URL | Request) => {
    const url = new URL(String(input));
    const page = Number(url.searchParams.get("page"));
    const workouts = Array.from({ length: 10 }, (_, i) => ({
      id: `w-${page}-${i}`,
      title: "Workout",
      start_time: "2026-08-01T10:00:00Z",
      end_time: "2026-08-01T11:00:00Z",
      exercises: [],
    }));
    return Promise.resolve(Response.json({ page, page_count: 101, workouts }));
  }) as typeof fetch;

  const res = await silenced(() => importHandler(db, hevy)(post({ provider: "hevy", action: "sync" })));
  assertEquals(res.status, 500);
  const body = await res.json();
  assertEquals([body.code, body.truncated, body.imported], ["history_truncated", true, 1000]);
  assertEquals(db.rows("external_activities").length, 1000);
  const [integration] = db.rows("user_integrations");
  assertEquals(integration.last_sync_at, "2026-09-01T00:00:00.000Z");
  assertEquals(integration.status, "error");
});

Deno.test("mobile-integration-sync: a thrown Hevy request timeout is a 502", async () => {
  const db = importDb("hevy");
  const timeout = new DOMException("The operation was aborted due to timeout", "TimeoutError");
  const hevy = (() => Promise.reject(timeout)) as typeof fetch;

  const res = await silenced(() => importHandler(db, hevy)(post({ provider: "hevy", action: "sync" })));
  assertEquals(res.status, 502);
  assertEquals((await res.json()).code, "provider_fetch_failed");
  const [integration] = db.rows("user_integrations");
  assertEquals(integration.status, "error");
  assertEquals(integration.error_message, "Provider sync failed; will retry");
});

Deno.test("mobile-integration-sync guard: neither stores nor returns workouts Phoenix sent", async () => {
  const db = importDb("hevy");
  const owner = String(db.rows("user_integrations")[0]?.user_id ?? db.rows("oauth_tokens")[0]?.user_id);
  const ref = "11111111-2222-4333-8444-555555555555";
  db.tables.hevy_exports = [{ user_id: owner, hevy_workout_id: null, export_ref: ref }];
  const hevy = (() => Promise.resolve(new Response(JSON.stringify({ page: 1, page_count: 1, workouts: [
    { id: "gym", title: "Gym", start_time: "2026-09-18T10:00:00Z", end_time: "2026-09-18T11:00:00Z" },
    { id: "sent", title: "Push Day", description: `x [phx:${ref}]`, start_time: "2026-09-18T10:00:00Z", end_time: "2026-09-18T11:00:00Z" },
  ] }), { status: 200 }))) as typeof fetch;
  const res = await silenced(() => importHandler(db, hevy)(post({ provider: "hevy", action: "sync" })));
  const body = await res.json();
  assertEquals(res.status, 200, JSON.stringify(body));
  // deno-lint-ignore no-explicit-any
  assertEquals(body.activities.map((a: any) => a.externalId), ["hevy-gym"]);
  assertEquals(db.rows("external_activities").map((r) => r.external_id), ["hevy-gym"]);
});

Deno.test("mobile-integration-sync guard: an unreadable export ledger fails the import and stores nothing", async () => {
  const db = importDb("hevy");
  const from = db.from.bind(db);
  // deno-lint-ignore no-explicit-any
  db.from = ((table: string) => table === "hevy_exports"
    ? { select: () => ({ eq: () => ({ in: () => Promise.resolve({ data: null, error: { message: "down" } }) }) }) }
    : from(table)) as any;
  const hevy = (() => Promise.resolve(new Response(JSON.stringify({ page: 1, page_count: 1, workouts: [
    { id: "gym", title: "Gym", start_time: "2026-09-18T10:00:00Z", end_time: "2026-09-18T11:00:00Z" },
  ] }), { status: 200 }))) as typeof fetch;
  const res = await silenced(() => importHandler(db, hevy)(post({ provider: "hevy", action: "sync" })));
  const body = await res.json();
  assertEquals(res.status, 502, JSON.stringify(body));
  assertEquals(body.code, "export_ledger_unavailable");
  assertEquals(db.rows("external_activities").length, 0);
});
