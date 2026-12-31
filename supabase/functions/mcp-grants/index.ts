import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { getCorsHeaders } from '../_shared/cors.ts';
import { mcpConnectorAccessForUser } from '../_shared/flags.ts';
import {
  connectorAddress,
  DEFAULT_MCP_ISSUER,
  findMcpClient,
  redirectAllowedForClient,
} from '../_shared/mcpClients.ts';
import {
  generateConnectorToken,
  isPkceChallengeFormat,
  sha256Hex,
} from '../_shared/mcpTokens.ts';
import { readBoundedRequestBody, REQUEST_BODY_LIMITS } from '../_shared/requestBody.ts';
import { requireSubscription } from '../_shared/requireSubscription.ts';

/**
 * Claude connector consent and revocation (issue #1558, phase 2). Runs under
 * the user's Portal session (verify_jwt = true, and the handler re-checks the
 * JWT). The user id comes only from that session; another user's grant is a
 * 404.
 *
 * POST { action, ... } with the user's JWT:
 *   status  {}                       -> { available, plan, connector_url, profiles, connections }
 *   approve { client_id, redirect_uri, code_challenge, code_challenge_method,
 *             resource, state?, local_profile_id? }
 *                                    -> { status: 'ok', redirect_to }
 *   revoke  { grant_id }             -> { revoked: true }
 *
 * `approve` re-checks the client, redirect, PKCE method, resource, switch and
 * Flame plan, then the profile choice (spec D5), then creates the grant and a
 * one-time code in create_mcp_grant (the 10-connection cap, signoff 2).
 * `revoke` runs before the plan check and works while the connector is off.
 * Codes, challenges and states are never logged.
 */

const ACTIONS = new Set(['status', 'approve', 'revoke']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATE_MAX = 512;

export interface GrantsDependencies {
  admin(): SupabaseClient;
  env(name: string): string | undefined;
  now(): Date;
  accessFor(userId: string): boolean;
}

function defaultDependencies(): GrantsDependencies {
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
    env: (name) => Deno.env.get(name),
    now: () => new Date(),
    accessFor: mcpConnectorAccessForUser,
  };
}

function json(body: unknown, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

interface ProfileRow {
  id: string;
  name: string;
}

/**
 * Whether the user must pick a profile (spec D5). No profile, or one profile
 * with id `default`, needs no picker. Anything else needs an explicit choice.
 */
export function profileChoiceRequired(profiles: readonly ProfileRow[]): boolean {
  if (profiles.length === 0) return false;
  return !(profiles.length === 1 && profiles[0].id === 'default');
}

/** Resolves the stored profile for an approval. Null return = a refusal reason. */
export function resolveProfileChoice(
  profiles: readonly ProfileRow[],
  body: Record<string, unknown>,
): { ok: true; value: string | null } | { ok: false; error: 'profile_choice_required' | 'invalid_profile' } {
  const required = profileChoiceRequired(profiles);
  const hasChoice = Object.prototype.hasOwnProperty.call(body, 'local_profile_id');
  if (!required) {
    // Nothing to choose: zero profiles stores all, one default profile stores its id.
    return { ok: true, value: profiles.length === 0 ? null : 'default' };
  }
  if (!hasChoice) return { ok: false, error: 'profile_choice_required' };
  const choice = body.local_profile_id;
  if (choice === null) return { ok: true, value: null }; // "All profiles", an explicit choice
  if (typeof choice === 'string' && profiles.some((profile) => profile.id === choice)) {
    return { ok: true, value: choice };
  }
  return { ok: false, error: 'invalid_profile' };
}

async function authenticate(
  req: Request,
  admin: SupabaseClient,
  cors: Record<string, string>,
): Promise<{ userId: string } | Response> {
  const authorization = req.headers.get('Authorization');
  const bearer = authorization ? /^Bearer ([^\s]+)$/.exec(authorization) : null;
  if (!bearer) return json({ error: 'Missing bearer token' }, 401, cors);
  let result: { data: { user: { id?: unknown } | null }; error: unknown };
  try {
    result = (await admin.auth.getUser(bearer[1])) as typeof result;
  } catch {
    return json({ error: 'Authentication service unavailable' }, 503, cors);
  }
  if (result.error) return json({ error: 'Invalid bearer token' }, 401, cors);
  const id = result.data.user?.id;
  if (typeof id !== 'string' || !UUID.test(id)) return json({ error: 'Invalid bearer token' }, 401, cors);
  return { userId: id.toLowerCase() };
}

async function loadProfiles(admin: SupabaseClient, userId: string): Promise<ProfileRow[] | null> {
  const { data, error } = await admin
    .from('local_profiles')
    .select('id, name, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });
  if (error) return null;
  return (data ?? []) as ProfileRow[];
}

async function status(
  admin: SupabaseClient,
  userId: string,
  deps: GrantsDependencies,
  cors: Record<string, string>,
): Promise<Response> {
  const available = deps.accessFor(userId);
  const profiles = await loadProfiles(admin, userId);
  if (profiles === null) return json({ error: 'temporarily_unavailable' }, 503, cors);

  const gate = await requireSubscription(admin, userId, 'FLAME', cors);
  const plan = gate.allowed ? 'flame' : gate.response.status === 402 ? 'plan_required' : 'billing_unavailable';

  const now = deps.now().toISOString();
  const { data: grants, error } = await admin
    .from('mcp_grants')
    .select('id, client_id, local_profile_id, created_at, last_used_at, mcp_tokens!inner(expires_at)')
    .eq('user_id', userId)
    .is('revoked_at', null)
    .gt('mcp_tokens.expires_at', now)
    .order('created_at', { ascending: false });
  if (error) return json({ error: 'temporarily_unavailable' }, 503, cors);

  const seen = new Set<string>();
  const connections = (grants ?? [])
    .filter((row: { id: string }) => {
      if (seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    })
    .map((row: { id: string; client_id: string; local_profile_id: string | null; created_at: string; last_used_at: string | null }) => ({
      id: row.id,
      client_name: findMcpClient(row.client_id)?.name ?? 'Unknown client',
      profile_id: row.local_profile_id,
      profile_name: row.local_profile_id === null
        ? 'All profiles'
        : profiles.find((profile) => profile.id === row.local_profile_id)?.name ?? null,
      created_at: row.created_at,
      last_used_at: row.last_used_at,
    }));

  return json(
    {
      available: available && plan === 'flame',
      plan,
      connector_url: available && plan === 'flame' ? connectorAddress(deps.env('SUPABASE_PUBLIC_URL') || deps.env('SUPABASE_URL') || '') : null,
      profile_choice_required: profileChoiceRequired(profiles),
      profiles: profiles.map((profile) => ({ id: profile.id, name: profile.name })),
      connections,
    },
    200,
    cors,
  );
}

async function approve(
  admin: SupabaseClient,
  userId: string,
  body: Record<string, unknown>,
  deps: GrantsDependencies,
  cors: Record<string, string>,
): Promise<Response> {
  // 1. Client, redirect and PKCE: checked before anything else. A bad link
  //    gets an error on the page, never a redirect.
  const client = findMcpClient(body.client_id);
  if (!client) return json({ error: 'invalid_request', message: 'Unknown client.' }, 400, cors);
  if (!redirectAllowedForClient(client, body.redirect_uri)) {
    return json({ error: 'invalid_request', message: 'Unknown redirect address.' }, 400, cors);
  }
  if (body.code_challenge_method !== 'S256' || !isPkceChallengeFormat(body.code_challenge)) {
    return json({ error: 'invalid_request', message: 'The code challenge is not valid.' }, 400, cors);
  }
  const resource = connectorAddress(deps.env('SUPABASE_PUBLIC_URL') || deps.env('SUPABASE_URL') || '');
  if (body.resource !== resource) {
    return json({ error: 'invalid_request', message: 'The connector address does not match.' }, 400, cors);
  }
  const state = body.state;
  if (state !== undefined && (typeof state !== 'string' || state.length > STATE_MAX)) {
    return json({ error: 'invalid_request', message: 'The state is not valid.' }, 400, cors);
  }

  // 2. Switch: while the connector is off for this user, approval is refused
  //    and no code is issued.
  if (!deps.accessFor(userId)) {
    return json({ error: 'temporarily_unavailable' }, 503, cors);
  }

  // 3. Plan: the connector needs Flame. Upgrading does not resume an
  //    approval; the page says to start again from Claude.
  const gate = await requireSubscription(admin, userId, 'FLAME', cors);
  if (!gate.allowed) {
    return gate.response.status === 402
      ? json({ error: 'plan_required' }, 402, cors)
      : json({ error: 'billing_unavailable' }, 503, cors);
  }

  // 4. Profile choice (D5). Refused, never assumed, when a picker was needed.
  const profiles = await loadProfiles(admin, userId);
  if (profiles === null) return json({ error: 'temporarily_unavailable' }, 503, cors);
  const choice = resolveProfileChoice(profiles, body);
  if (!choice.ok) {
    return json(
      {
        error: choice.error,
        message: choice.error === 'profile_choice_required'
          ? 'Choose which profile Claude can read, or All profiles.'
          : 'That profile is not one of your profiles.',
      },
      400,
      cors,
    );
  }

  // 5. Grant and one-time code, under the per-user lock and cap (signoff 2).
  const code = generateConnectorToken();
  const { data, error } = await admin.rpc('create_mcp_grant', {
    p_user_id: userId,
    p_client_id: client.clientId,
    p_local_profile_id: choice.value,
    p_code_hash: await sha256Hex(code),
    p_redirect_uri: body.redirect_uri,
    p_code_challenge: body.code_challenge,
  });
  if (error) return json({ error: 'temporarily_unavailable' }, 503, cors);
  const row = Array.isArray(data) ? data[0] : data;
  const resultStatus = (row as { result_status?: string } | undefined)?.result_status;
  if (resultStatus === 'limit_reached') {
    return json(
      { error: 'limit_reached', message: 'You already have 10 active Claude connections. Disconnect one in Profile > Settings first.' },
      409,
      cors,
    );
  }
  if (resultStatus !== 'ok') return json({ error: 'temporarily_unavailable' }, 503, cors);

  console.log(JSON.stringify({ event: 'mcp_grant_created' }));
  const params = new URLSearchParams({ code, iss: deps.env('MCP_ISSUER') || DEFAULT_MCP_ISSUER });
  if (typeof state === 'string') params.set('state', state);
  const separator = String(body.redirect_uri).includes('?') ? '&' : '?';
  return json({ status: 'ok', redirect_to: `${body.redirect_uri}${separator}${params.toString()}` }, 200, cors);
}

async function revoke(
  admin: SupabaseClient,
  userId: string,
  body: Record<string, unknown>,
  cors: Record<string, string>,
): Promise<Response> {
  // Runs before any plan check, so a lapsed or switched-off user can still disconnect.
  if (typeof body.grant_id !== 'string' || !UUID.test(body.grant_id)) {
    return json({ error: 'invalid_request', message: 'grant_id must be a connection id.' }, 400, cors);
  }
  const { data, error } = await admin.rpc('revoke_mcp_grant', {
    p_user_id: userId,
    p_grant_id: body.grant_id,
  });
  if (error) return json({ error: 'temporarily_unavailable' }, 503, cors);
  if (data !== 'ok') return json({ error: 'not_found' }, 404, cors);
  console.log(JSON.stringify({ event: 'mcp_grant_revoked' }));
  return json({ revoked: true }, 200, cors);
}

export async function handleRequest(req: Request, deps: GrantsDependencies = defaultDependencies()): Promise<Response> {
  const cors = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405, cors);

  try {
    const admin = deps.admin();
    const auth = await authenticate(req, admin, cors);
    if (auth instanceof Response) return auth;

    const read = await readBoundedRequestBody(req, REQUEST_BODY_LIMITS.mcpGrants);
    if (read.kind === 'too_large') return json({ error: 'payload_too_large' }, 413, cors);
    if (read.kind !== 'ok') return json({ error: 'invalid_request' }, 400, cors);
    let body: unknown;
    try {
      body = JSON.parse(new TextDecoder().decode(read.bytes));
    } catch {
      return json({ error: 'invalid_request', message: 'The body is not JSON.' }, 400, cors);
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return json({ error: 'invalid_request', message: 'The body must be an object.' }, 400, cors);
    }
    const record = body as Record<string, unknown>;
    const action = record.action;
    if (typeof action !== 'string' || !ACTIONS.has(action)) {
      return json({ error: 'invalid_request', message: 'Unknown action.' }, 400, cors);
    }

    if (action === 'status') return await status(admin, auth.userId, deps, cors);
    if (action === 'approve') return await approve(admin, auth.userId, record, deps, cors);
    return await revoke(admin, auth.userId, record, cors);
  } catch {
    console.error('[MCP_GRANTS] unexpected failure');
    return json({ error: 'temporarily_unavailable' }, 503, getCorsHeaders(req));
  }
}

if (import.meta.main) {
  Deno.serve((req) => handleRequest(req));
}
