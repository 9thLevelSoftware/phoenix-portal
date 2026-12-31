import { assert, assertEquals, assertNotEquals } from "jsr:@std/assert@1";
import {
  generateConnectorToken,
  isConnectorTokenFormat,
  isPkceChallengeFormat,
  isPkceVerifierFormat,
  pkceS256Challenge,
  sha256Hex,
} from "./mcpTokens.ts";

Deno.test("RFC 7636 appendix B vector for S256", async () => {
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  assertEquals(
    await pkceS256Challenge(verifier),
    "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  );
});

Deno.test("generated tokens are opaque 43-character base64url, never JWTs", () => {
  const a = generateConnectorToken();
  const b = generateConnectorToken();
  assert(isConnectorTokenFormat(a));
  assertNotEquals(a, b);
  assertEquals(a.includes("."), false);
});

Deno.test("token format rejects JWT-shaped and padded values", () => {
  assertEquals(isConnectorTokenFormat("a.b.c"), false);
  assertEquals(isConnectorTokenFormat("A".repeat(42)), false);
  assertEquals(isConnectorTokenFormat("A".repeat(44)), false);
  assertEquals(isConnectorTokenFormat("A".repeat(43) + "="), false);
  assertEquals(isConnectorTokenFormat(undefined), false);
});

Deno.test("PKCE verifier and challenge formats", () => {
  assert(isPkceVerifierFormat("a".repeat(43)));
  assert(isPkceVerifierFormat("a".repeat(128)));
  assertEquals(isPkceVerifierFormat("a".repeat(42)), false);
  assertEquals(isPkceVerifierFormat("a".repeat(129)), false);
  assertEquals(isPkceVerifierFormat("a b" + "a".repeat(40)), false);
  assert(isPkceChallengeFormat("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"));
  assertEquals(isPkceChallengeFormat("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw+cM"), false);
});

Deno.test("sha256Hex is lower-case hex of 64 characters", async () => {
  const hash = await sha256Hex("abc");
  assertEquals(hash, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});
