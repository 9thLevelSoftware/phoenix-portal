import { assertEquals } from "jsr:@std/assert@1";
import { handleRequest, profileChoiceRequired, resolveProfileChoice } from "./index.ts";

const DEFAULT_ONLY = [{ id: "default", name: "Me" }];
const TWO = [{ id: "p1", name: "A" }, { id: "p2", name: "B" }];
const ONE_UUID = [{ id: "7f3c2d1e-0000-4000-8000-000000000001", name: "Solo" }];

Deno.test("profile picker is skipped only for none or a single default profile", () => {
  assertEquals(profileChoiceRequired([]), false);
  assertEquals(profileChoiceRequired(DEFAULT_ONLY), false);
  assertEquals(profileChoiceRequired(ONE_UUID), true);
  assertEquals(profileChoiceRequired(TWO), true);
});

Deno.test("a required choice is never assumed to mean all profiles", () => {
  assertEquals(resolveProfileChoice(TWO, {}), { ok: false, error: "profile_choice_required" });
  assertEquals(resolveProfileChoice(ONE_UUID, {}), { ok: false, error: "profile_choice_required" });
  assertEquals(resolveProfileChoice(TWO, { local_profile_id: null }), { ok: true, value: null });
  assertEquals(resolveProfileChoice(TWO, { local_profile_id: "p2" }), { ok: true, value: "p2" });
  assertEquals(resolveProfileChoice(TWO, { local_profile_id: "nope" }), { ok: false, error: "invalid_profile" });
  assertEquals(resolveProfileChoice(TWO, { local_profile_id: 5 }), { ok: false, error: "invalid_profile" });
});

Deno.test("with nothing to choose, the stored value is computed on the server", () => {
  assertEquals(resolveProfileChoice([], {}), { ok: true, value: null });
  assertEquals(resolveProfileChoice(DEFAULT_ONLY, { local_profile_id: null }), { ok: true, value: "default" });
  assertEquals(resolveProfileChoice(DEFAULT_ONLY, {}), { ok: true, value: "default" });
});

const fake = (userOk: boolean) => ({
  admin: () => ({
    auth: { getUser: () => Promise.resolve(userOk ? { data: { user: { id: "11111111-2222-4333-8444-555555555555" } }, error: null } : { data: { user: null }, error: { status: 401 } }) },
    rpc() {
      throw new Error("no RPC expected");
    },
    from() {
      throw new Error("no table access expected");
    },
  }) as never,
  env: () => undefined,
  now: () => new Date(),
  accessFor: () => false,
});

Deno.test("grants endpoint: only POST, and a session is required", async () => {
  const get = await handleRequest(new Request("https://x.test/", { method: "GET" }), fake(true));
  assertEquals(get.status, 405);
  const noAuth = await handleRequest(new Request("https://x.test/", { method: "POST", body: "{}" }), fake(true));
  assertEquals(noAuth.status, 401);
  const badToken = await handleRequest(
    new Request("https://x.test/", { method: "POST", headers: { authorization: "Bearer t" }, body: "{}" }),
    fake(false),
  );
  assertEquals(badToken.status, 401);
});

Deno.test("approve refuses an unknown client before any database call", async () => {
  const res = await handleRequest(
    new Request("https://x.test/", {
      method: "POST",
      headers: { authorization: "Bearer t" },
      body: JSON.stringify({ action: "approve", client_id: "https://evil.example", redirect_uri: "http://localhost/callback" }),
    }),
    fake(true),
  );
  assertEquals(res.status, 400);
  assertEquals((await res.json()).error, "invalid_request");
});

Deno.test("revoke with a malformed grant id is refused before any database call", async () => {
  const res = await handleRequest(
    new Request("https://x.test/", {
      method: "POST",
      headers: { authorization: "Bearer t" },
      body: JSON.stringify({ action: "revoke", grant_id: "not-a-uuid" }),
    }),
    fake(true),
  );
  assertEquals(res.status, 400);
});

Deno.test("unknown actions are refused", async () => {
  const res = await handleRequest(
    new Request("https://x.test/", { method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify({ action: "delete_all" }) }),
    fake(true),
  );
  assertEquals(res.status, 400);
});
