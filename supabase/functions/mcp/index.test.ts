import { assert, assertEquals } from "jsr:@std/assert@1";
import { handleRequest, publicConfig } from "./index.ts";
import { CLAUDE_APPS_CLIENT_ID, CLAUDE_APPS_REDIRECT_URI } from "../_shared/mcpClients.ts";

const ENV: Record<string, string> = {
  SUPABASE_PUBLIC_URL: "https://abcd.supabase.co",
  SUPABASE_URL: "http://127.0.0.1:54321",
};

/** Fake service client: records every RPC and fails the test if one is called. */
function fakeDeps(options: { allowed?: boolean } = {}) {
  const rpcCalls: string[] = [];
  const admin = {
    from() {
      throw new Error("no table access expected in this test");
    },
    rpc(name: string) {
      rpcCalls.push(name);
      return Promise.resolve({ data: null, error: null });
    },
  };
  return {
    rpcCalls,
    deps: {
      admin: () => admin as never,
      sql: () => null,
      env: (name: string) => ENV[name],
      now: () => new Date("2026-12-30T12:00:00Z"),
      accessFor: () => options.allowed ?? false,
    },
  };
}

Deno.test("publicConfig builds the address from the public URL, not the request", () => {
  const config = publicConfig((name) => ({ SUPABASE_PUBLIC_URL: "https://abcd.supabase.co", SUPABASE_URL: "http://kong:8000" } as Record<string, string>)[name]);
  assertEquals(config.resource, "https://abcd.supabase.co/functions/v1/mcp");
  assertEquals(config.issuer, "https://phoenix-portal.com");
  const fallback = publicConfig((name) => (name === "SUPABASE_URL" ? "https://efgh.supabase.co" : undefined));
  assertEquals(fallback.resource, "https://efgh.supabase.co/functions/v1/mcp");
});

Deno.test("protected resource metadata is served without a token", async () => {
  const { deps } = fakeDeps();
  const res = await handleRequest(new Request("https://x.test/mcp/oauth-protected-resource"), deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.resource, "https://abcd.supabase.co/functions/v1/mcp");
  assertEquals(body.authorization_servers, ["https://phoenix-portal.com"]);
  assertEquals(body.bearer_methods_supported, ["header"]);
});

Deno.test("GET /mcp is 405 and an unknown path is 404", async () => {
  const { deps } = fakeDeps();
  assertEquals((await handleRequest(new Request("https://x.test/mcp"), deps)).status, 405);
  assertEquals((await handleRequest(new Request("https://x.test/other"), deps)).status, 404);
});

Deno.test("POST /mcp without a connector token is 401 with resource metadata", async () => {
  const { deps } = fakeDeps();
  const res = await handleRequest(new Request("https://x.test/mcp", { method: "POST", body: "{}" }), deps);
  assertEquals(res.status, 401);
  assertEquals(
    res.headers.get("WWW-Authenticate"),
    'Bearer resource_metadata="https://abcd.supabase.co/functions/v1/mcp/oauth-protected-resource"',
  );
});

Deno.test("POST /mcp with a JWT-shaped bearer is refused before any lookup", async () => {
  const { deps, rpcCalls } = fakeDeps();
  const res = await handleRequest(
    new Request("https://x.test/mcp", { method: "POST", headers: { authorization: "Bearer a.b.c" }, body: "{}" }),
    deps,
  );
  assertEquals(res.status, 401);
  assertEquals(rpcCalls, []);
});

Deno.test("token route refuses a non-form body and an unknown client", async () => {
  const { deps, rpcCalls } = fakeDeps();
  const json = await handleRequest(
    new Request("https://x.test/mcp/token", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }),
    deps,
  );
  assertEquals(json.status, 400);
  const unknown = await handleRequest(
    new Request("https://x.test/mcp/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "grant_type=authorization_code&client_id=https%3A%2F%2Fevil.example",
    }),
    deps,
  );
  assertEquals(unknown.status, 401);
  assertEquals((await unknown.json()).error, "invalid_client");
  assertEquals(rpcCalls, []);
});

Deno.test("token route refuses missing or malformed parameters before calling the database", async () => {
  const { deps, rpcCalls } = fakeDeps();
  const form = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: CLAUDE_APPS_CLIENT_ID,
    redirect_uri: CLAUDE_APPS_REDIRECT_URI,
    code: "short",
    code_verifier: "a".repeat(43),
  });
  const res = await handleRequest(
    new Request("https://x.test/mcp/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    }),
    deps,
  );
  assertEquals(res.status, 400);
  assertEquals((await res.json()).error, "invalid_grant");
  assertEquals(rpcCalls, []);
});

Deno.test("refresh grant with a malformed token never reaches the database", async () => {
  const { deps, rpcCalls } = fakeDeps();
  const res = await handleRequest(
    new Request("https://x.test/mcp/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", client_id: CLAUDE_APPS_CLIENT_ID, refresh_token: "x" }).toString(),
    }),
    deps,
  );
  assertEquals(res.status, 400);
  assertEquals(rpcCalls, []);
});

Deno.test("unsupported grant types are refused", async () => {
  const { deps } = fakeDeps();
  const res = await handleRequest(
    new Request("https://x.test/mcp/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "password", client_id: CLAUDE_APPS_CLIENT_ID }).toString(),
    }),
    deps,
  );
  assertEquals(res.status, 400);
  assertEquals((await res.json()).error, "unsupported_grant_type");
});

Deno.test("while the connector is off, a code exchange is refused and the code is not used", async () => {
  // The owner lookup would need a table; the fake throws, so reaching it is a failure
  // for a request whose code is well formed. Use a well-formed code and assert that the
  // refusal happens without an exchange RPC.
  const rpcCalls: string[] = [];
  const admin = {
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        is() { return this; },
        gt() { return this; },
        maybeSingle() {
          return Promise.resolve({ data: { mcp_grants: { user_id: "11111111-2222-4333-8444-555555555555" } }, error: null });
        },
      };
    },
    rpc(name: string) {
      rpcCalls.push(name);
      return Promise.resolve({ data: "ok", error: null });
    },
  };
  const res = await handleRequest(
    new Request("https://x.test/mcp/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: CLAUDE_APPS_CLIENT_ID,
        redirect_uri: CLAUDE_APPS_REDIRECT_URI,
        code: "A".repeat(43),
        code_verifier: "a".repeat(43),
      }).toString(),
    }),
    { admin: () => admin as never, sql: () => null, env: (n) => ENV[n], now: () => new Date(), accessFor: () => false },
  );
  assertEquals(res.status, 503);
  assertEquals((await res.json()).error, "temporarily_unavailable");
  assertEquals(rpcCalls, []);
  assert(res.headers.get("Retry-After"));
});
