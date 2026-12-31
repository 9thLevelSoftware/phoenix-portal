import { assertEquals } from "jsr:@std/assert@1";
import { mcpConnectorGrantsAccess, parseMcpConnectorAccess } from "./flags.ts";

const USER = "11111111-2222-4333-8444-555555555555";
const OTHER = "66666666-7777-4888-8999-aaaaaaaaaaaa";
const LIST = `${USER}, ${OTHER}`;

Deno.test("MCP_CONNECTOR_ACCESS parsing: unset, off, all, list, invalid", () => {
  assertEquals(parseMcpConnectorAccess(undefined), { kind: "unset" });
  assertEquals(parseMcpConnectorAccess(""), { kind: "unset" });
  assertEquals(parseMcpConnectorAccess("   "), { kind: "unset" });
  assertEquals(parseMcpConnectorAccess("off"), { kind: "off" });
  assertEquals(parseMcpConnectorAccess("OFF"), { kind: "off" });
  assertEquals(parseMcpConnectorAccess("all"), { kind: "all" });
  assertEquals(parseMcpConnectorAccess(LIST), { kind: "users", userIds: [USER, OTHER] });
  // Anything present but unreadable is off, never all (signoff 5).
  assertEquals(parseMcpConnectorAccess("yes"), { kind: "off" });
  assertEquals(parseMcpConnectorAccess(`${USER},`), { kind: "off" });
  assertEquals(parseMcpConnectorAccess(`${USER},not-a-uuid`), { kind: "off" });
});

// Spec D1 table, every row, before and after release.
Deno.test("access table before release (MCP_CONNECTOR_RELEASED = false)", () => {
  const released = false;
  assertEquals(mcpConnectorGrantsAccess(parseMcpConnectorAccess(undefined), released, USER), false);
  assertEquals(mcpConnectorGrantsAccess(parseMcpConnectorAccess("off"), released, USER), false);
  assertEquals(mcpConnectorGrantsAccess(parseMcpConnectorAccess("all"), released, USER), false);
  assertEquals(mcpConnectorGrantsAccess(parseMcpConnectorAccess(LIST), released, USER), true);
  assertEquals(mcpConnectorGrantsAccess(parseMcpConnectorAccess(LIST), released, "99999999-0000-4000-8000-000000000000"), false);
  assertEquals(mcpConnectorGrantsAccess(parseMcpConnectorAccess("garbage"), released, USER), false);
});

Deno.test("access table after release (MCP_CONNECTOR_RELEASED = true)", () => {
  const released = true;
  assertEquals(mcpConnectorGrantsAccess(parseMcpConnectorAccess(undefined), released, USER), true);
  assertEquals(mcpConnectorGrantsAccess(parseMcpConnectorAccess("off"), released, USER), false);
  assertEquals(mcpConnectorGrantsAccess(parseMcpConnectorAccess("all"), released, USER), true);
  // A leftover list cannot hold the feature back: every user on the plan.
  assertEquals(mcpConnectorGrantsAccess(parseMcpConnectorAccess(LIST), released, "99999999-0000-4000-8000-000000000000"), true);
  assertEquals(mcpConnectorGrantsAccess(parseMcpConnectorAccess("garbage"), released, USER), false);
});

Deno.test("user id comparison is case-insensitive", () => {
  const access = parseMcpConnectorAccess(LIST.toUpperCase());
  assertEquals(mcpConnectorGrantsAccess(access, false, USER), true);
});
