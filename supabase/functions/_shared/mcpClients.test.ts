import { assertEquals } from "jsr:@std/assert@1";
import {
  CLAUDE_APPS_CLIENT_ID,
  CLAUDE_APPS_REDIRECT_URI,
  CLAUDE_CODE_CLIENT_ID,
  connectorAddress,
  findMcpClient,
  redirectAllowedForClient,
  resourceMetadataAddress,
} from "./mcpClients.ts";

Deno.test("only the two pinned clients are known", () => {
  assertEquals(findMcpClient(CLAUDE_APPS_CLIENT_ID)?.name, "Claude");
  assertEquals(findMcpClient(CLAUDE_CODE_CLIENT_ID)?.name, "Claude Code");
  assertEquals(findMcpClient("https://evil.example/client"), null);
  assertEquals(findMcpClient(undefined), null);
  assertEquals(findMcpClient(["https://claude.ai/oauth/mcp-oauth-client-metadata"]), null);
});

Deno.test("Claude apps: exact redirect only", () => {
  const client = findMcpClient(CLAUDE_APPS_CLIENT_ID)!;
  assertEquals(redirectAllowedForClient(client, CLAUDE_APPS_REDIRECT_URI), true);
  assertEquals(redirectAllowedForClient(client, CLAUDE_APPS_REDIRECT_URI + "?x=1"), false);
  assertEquals(redirectAllowedForClient(client, "https://claude.ai/api/mcp/auth_callback/"), false);
  assertEquals(redirectAllowedForClient(client, "https://claude.ai.evil.example/api/mcp/auth_callback"), false);
  assertEquals(redirectAllowedForClient(client, "http://claude.ai/api/mcp/auth_callback"), false);
  assertEquals(redirectAllowedForClient(client, undefined), false);
  assertEquals(redirectAllowedForClient(client, ""), false);
});

Deno.test("Claude Code: loopback http on /callback with any port", () => {
  const client = findMcpClient(CLAUDE_CODE_CLIENT_ID)!;
  for (const uri of [
    "http://localhost/callback",
    "http://127.0.0.1/callback",
    "http://localhost:53682/callback",
    "http://127.0.0.1:1/callback",
  ]) {
    assertEquals(redirectAllowedForClient(client, uri), true, uri);
  }
});

Deno.test("Claude Code: look-alike hosts, schemes, paths and userinfo refused", () => {
  const client = findMcpClient(CLAUDE_CODE_CLIENT_ID)!;
  for (const uri of [
    "http://localhost.evil.example/callback",
    "http://127.0.0.1.evil.example/callback",
    "http://evil.example/localhost/callback",
    "https://localhost/callback",
    "http://localhost/callback2",
    "http://localhost/callback?x=1",
    "http://localhost/callback#frag",
    "http://user@localhost/callback",
    "http://user:pw@127.0.0.1/callback",
    "http://[::1]/callback",
    "http://localhost:/callback",
    "http://localhost/callback?",
    "http://localhost/callback#",
    "http://localhost/callback\n",
    "not a url",
  ]) {
    assertEquals(redirectAllowedForClient(client, uri), false, uri);
  }
});

Deno.test("connector and metadata addresses", () => {
  assertEquals(
    connectorAddress("https://abcd.supabase.co/"),
    "https://abcd.supabase.co/functions/v1/mcp",
  );
  assertEquals(
    resourceMetadataAddress("https://abcd.supabase.co/functions/v1/mcp"),
    "https://abcd.supabase.co/functions/v1/mcp/oauth-protected-resource",
  );
});
