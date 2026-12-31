import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { createMcpHandler, McpServer } from 'npm:@modelcontextprotocol/server@2.6.0';
import { mcpConnectorAccessForUser } from '../_shared/flags.ts';
import {
  connectorAddress,
  DEFAULT_MCP_ISSUER,
  findMcpClient,
  redirectAllowedForClient,
  resourceMetadataAddress,
} from '../_shared/mcpClients.ts';
import { connectorDatabase, type ReadGrant, readAsGrant } from '../_shared/mcpReadTransaction.ts';
import { registerConnectorTools, type ToolContext } from '../_shared/mcpTools.ts';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  generateConnectorToken,
  isConnectorTokenFormat,
  isPkceVerifierFormat,
  pkceS256Challenge,
  sha256Hex,
} from '../_shared/mcpTokens.ts';
import { checkRateLimit } from '../_shared/rateLimit.ts';
import { readBoundedRequestBody, REQUEST_BODY_LIMITS } from '../_shared/requestBody.ts';
import { requireSubscription } from '../_shared/requireSubscription.ts';

/**
 * Claude connector (issue #1558, phase 2): the MCP endpoint and the OAuth
 * token route. The function ships with the connector switched off: access is
 * decided by MCP_CONNECTOR_ACCESS and MCP_CONNECTOR_RELEASED (see flags.ts).
 *
 * Routes (verify_jwt = false; the bearer token or the code is the credential):
 *   POST /mcp                      MCP messages (Streamable HTTP; one JSON or SSE response)
 *   GET  /mcp/oauth-protected-resource   resource metadata
 *   POST /mcp/token                authorization_code and refresh_token grants
 *   GET  /mcp                      405
 *
 * Auth order for POST /mcp (spec packet 2): bearer format, then token lookup
 * (hash, kind access, unexpired, grant not revoked), then the MCP server. Each
 * tool call also runs `guard()`: access setting, Flame plan, rate limit.
 * Tokens, codes and tool arguments are never logged.
 */

const TOOL_RATE_LIMIT = { maxRequests: 60, windowSeconds: 60 } as const;
const LAST_USED_INTERVAL_MS = 60_000;

interface PublicConfig {
  resource: string;
  issuer: string;
}

export function publicConfig(env: (name: string) => string | undefined): PublicConfig {
  const base = env('SUPABASE_PUBLIC_URL') || env('SUPABASE_URL') || '';
  return {
    resource: connectorAddress(base),
    issuer: env('MCP_ISSUER') || DEFAULT_MCP_ISSUER,
  };
}

export interface McpDependencies {
  admin(): SupabaseClient;
  sql(): ReturnType<typeof connectorDatabase> | null;
  env(name: string): string | undefined;
  now(): Date;
  accessFor(userId: string): boolean;
}

function defaultDependencies(): McpDependencies {
  let admin: SupabaseClient | null = null;
  return {
    admin() {
      if (!admin) {
        admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
      }
      return admin;
    },
    sql() {
      const url = Deno.env.get('SUPABASE_DB_URL');
      return url ? connectorDatabase(url) : null;
    },
    env: (name) => Deno.env.get(name),
    now: () => new Date(),
    accessFor: mcpConnectorAccessForUser,
  };
}

const JSON_HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } as const;

function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...headers } });
}

function oauthError(error: string, status: number, description?: string): Response {
  return json(description ? { error, error_description: description } : { error }, status);
}

function unauthorized(config: PublicConfig): Response {
  return new Response(JSON.stringify({ error: 'invalid_token' }), {
    status: 401,
    headers: {
      'Content-Type': 'application/json',
      'WWW-Authenticate': `Bearer resource_metadata="${resourceMetadataAddress(config.resource)}"`,
    },
  });
}

interface AccessGrant {
  id: string;
  user_id: string;
  client_id: string;
  local_profile_id: string | null;
}

/** Hash the bearer token and load its live grant. Null when it is unknown, expired or revoked. */
export async function grantForAccessToken(
  admin: SupabaseClient,
  token: string,
  now: Date,
): Promise<{ grant: AccessGrant | null; error: boolean }> {
  const hash = await sha256Hex(token);
  const { data, error } = await admin
    .from('mcp_tokens')
    .select('expires_at, mcp_grants!inner(id, user_id, client_id, local_profile_id, revoked_at)')
    .eq('token_hash', hash)
    .eq('kind', 'access')
    .gt('expires_at', now.toISOString())
    .maybeSingle();
  if (error) return { grant: null, error: true };
  const row = data as { mcp_grants: (AccessGrant & { revoked_at: string | null }) | null } | null;
  const grant = row?.mcp_grants;
  if (!grant || grant.revoked_at !== null) return { grant: null, error: false };
  return {
    grant: {
      id: grant.id,
      user_id: grant.user_id,
      client_id: grant.client_id,
      local_profile_id: grant.local_profile_id,
    },
    error: false,
  };
}

async function touchLastUsed(admin: SupabaseClient, grantId: string, now: Date): Promise<void> {
  const threshold = new Date(now.getTime() - LAST_USED_INTERVAL_MS).toISOString();
  // Throttled to once a minute by the filter, not by a read-then-write.
  await admin
    .from('mcp_grants')
    .update({ last_used_at: now.toISOString() })
    .eq('id', grantId)
    .or(`last_used_at.is.null,last_used_at.lt.${threshold}`);
}

/** The guard every tool call passes: access setting, Flame plan, rate limit. */
export async function toolGuard(
  admin: SupabaseClient,
  userId: string,
  accessFor: (userId: string) => boolean,
): Promise<string | null> {
  if (!accessFor(userId)) {
    return 'The Claude connector is not available for this account right now. Your connection is kept; try again later.';
  }
  const gate = await requireSubscription(admin, userId, 'FLAME', {});
  if (!gate.allowed) {
    return gate.response.status === 402
      ? 'A Flame plan is needed to use the Phoenix connector. Your connection is kept and works again on renewal.'
      : 'Billing status is unavailable right now. Try again shortly.';
  }
  // One limit per user across all tools (spec packet 2: 60 calls a minute).
  const limit = await checkRateLimit(admin, { key: 'mcp_tools', userId, ...TOOL_RATE_LIMIT }, {});
  if (!limit.allowed) {
    return limit.response?.status === 503
      ? 'Rate limit check is unavailable. Try again shortly.'
      : 'Too many requests. Try again in a minute.';
  }
  return null;
}

function buildServer(ctx: ToolContext): McpServer {
  const server = new McpServer({ name: 'phoenix-portal', version: '1.0.0' });
  registerConnectorTools(server, ctx);
  return server;
}

async function handleMcp(req: Request, config: PublicConfig, deps: McpDependencies): Promise<Response> {
  const header = req.headers.get('authorization');
  const token = header ? /^Bearer ([^\s]+)$/.exec(header)?.[1] : undefined;
  if (!token || !isConnectorTokenFormat(token)) return unauthorized(config);

  const admin = deps.admin();
  const lookup = await grantForAccessToken(admin, token, deps.now());
  if (lookup.error) {
    console.error('[MCP] token lookup failed');
    return json({ error: 'temporarily_unavailable' }, 503, { 'Retry-After': '30' });
  }
  const grant = lookup.grant;
  if (!grant) return unauthorized(config);

  await touchLastUsed(admin, grant.id, deps.now()).catch(() => undefined);

  const sql = deps.sql();
  if (!sql) {
    console.error('[MCP] database connection is not configured');
    return json({ error: 'temporarily_unavailable' }, 503, { 'Retry-After': '30' });
  }

  const readGrant: ReadGrant = { user_id: grant.user_id };
  const scope = { user_id: grant.user_id, local_profile_id: grant.local_profile_id };
  const ctx: ToolContext = {
    scope,
    guard: () => toolGuard(admin, grant.user_id, deps.accessFor),
    read: (work) => readAsGrant(sql, readGrant, work),
    log: (tool, outcome, rows, duration_ms) =>
      console.log(JSON.stringify({ event: 'mcp_tool', tool, outcome, rows, duration_ms })),
  };

  // Bounded read first, so an oversized body never reaches the MCP package.
  const body = await readBoundedRequestBody(req, REQUEST_BODY_LIMITS.mcpMessage);
  if (body.kind !== 'ok') {
    return json({ error: 'payload_too_large' }, body.kind === 'too_large' ? 413 : 400);
  }
  const bounded = new Request(req.url, {
    method: req.method,
    headers: req.headers,
    body: new Uint8Array(body.bytes),
  });

  // A fresh server per request: the tools read this request's grant from `ctx`.
  const handler = createMcpHandler(() => buildServer(ctx), { responseMode: 'json' });
  return await handler.fetch(bounded, {
    authInfo: {
      token: 'redacted',
      clientId: grant.client_id,
      scopes: ['read'],
      extra: { grant },
    },
  });
}

async function handleToken(req: Request, config: PublicConfig, deps: McpDependencies): Promise<Response> {
  if (req.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/x-www-form-urlencoded') {
    return oauthError('invalid_request', 400, 'Send a form-encoded body.');
  }
  const read = await readBoundedRequestBody(req, REQUEST_BODY_LIMITS.mcpToken);
  if (read.kind !== 'ok') return oauthError('invalid_request', 400, 'The body is too large.');
  const form = new URLSearchParams(new TextDecoder().decode(read.bytes));

  const grantType = form.get('grant_type');
  const clientId = form.get('client_id') ?? '';
  const client = findMcpClient(clientId);
  if (!client) return oauthError('invalid_client', 401);

  const admin = deps.admin();
  const now = deps.now();

  if (grantType === 'authorization_code') {
    const code = form.get('code') ?? '';
    const redirectUri = form.get('redirect_uri') ?? '';
    const verifier = form.get('code_verifier') ?? '';
    const resource = form.get('resource');
    if (!isConnectorTokenFormat(code) || !redirectAllowedForClient(client, redirectUri) || !isPkceVerifierFormat(verifier)) {
      return oauthError('invalid_grant', 400);
    }
    if (resource !== null && resource !== config.resource) {
      return oauthError('invalid_target', 400);
    }

    // While the connector is off for this user, refuse without using the code,
    // so the approval still works once it is switched back on (spec D3).
    const codeHash = await sha256Hex(code);
    const peek = await admin
      .from('mcp_tokens')
      .select('mcp_grants!inner(user_id)')
      .eq('token_hash', codeHash)
      .eq('kind', 'code')
      .is('used_at', null)
      .gt('expires_at', now.toISOString())
      .maybeSingle();
    if (peek.error) return oauthError('temporarily_unavailable', 503);
    const owner = (peek.data as { mcp_grants: { user_id: string } | null } | null)?.mcp_grants?.user_id;
    if (owner && !deps.accessFor(owner)) {
      return json({ error: 'temporarily_unavailable' }, 503, { 'Retry-After': '300' });
    }

    const access = generateConnectorToken();
    const refresh = generateConnectorToken();
    const { data, error } = await admin.rpc('exchange_mcp_code', {
      p_code_hash: codeHash,
      p_client_id: client.clientId,
      p_redirect_uri: redirectUri,
      p_challenge: await pkceS256Challenge(verifier),
      p_access_hash: await sha256Hex(access),
      p_refresh_hash: await sha256Hex(refresh),
    });
    if (error) return oauthError('temporarily_unavailable', 503);
    if (data !== 'ok') return oauthError('invalid_grant', 400);
    return tokenResponse(access, refresh);
  }

  if (grantType === 'refresh_token') {
    const refreshToken = form.get('refresh_token') ?? '';
    if (!isConnectorTokenFormat(refreshToken)) return oauthError('invalid_grant', 400);
    // Refresh keeps working while the connector is off, below Flame and when
    // billing is unreadable (spec D3). Tool calls refuse data meanwhile.
    const access = generateConnectorToken();
    const refresh = generateConnectorToken();
    const { data, error } = await admin.rpc('refresh_mcp_token', {
      p_old_hash: await sha256Hex(refreshToken),
      p_client_id: client.clientId,
      p_access_hash: await sha256Hex(access),
      p_refresh_hash: await sha256Hex(refresh),
    });
    if (error) return oauthError('temporarily_unavailable', 503);
    if (data !== 'ok') return oauthError('invalid_grant', 400);
    return tokenResponse(access, refresh);
  }

  return oauthError('unsupported_grant_type', 400);
}

function tokenResponse(access: string, refresh: string): Response {
  return json(
    {
      access_token: access,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: refresh,
    },
    200,
  );
}

export async function handleRequest(req: Request, deps: McpDependencies = defaultDependencies()): Promise<Response> {
  const config = publicConfig(deps.env);
  const { pathname } = new URL(req.url);

  if (pathname === '/mcp/oauth-protected-resource') {
    if (req.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
    return json(
      {
        resource: config.resource,
        authorization_servers: [config.issuer],
        bearer_methods_supported: ['header'],
      },
      200,
    );
  }

  if (pathname === '/mcp/token') {
    if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    return await handleToken(req, config, deps);
  }

  if (pathname === '/mcp') {
    if (req.method === 'GET') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    return await handleMcp(req, config, deps);
  }

  return new Response('not found', { status: 404 });
}

if (import.meta.main) {
  Deno.serve((req) => handleRequest(req));
}
