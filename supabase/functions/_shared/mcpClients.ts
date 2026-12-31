/**
 * The two Claude clients the Portal connector accepts (issue #1558, phase 2).
 *
 * Claude publishes these as Client ID Metadata Documents, so the Portal keeps
 * no client registry and needs no registration endpoint. Anything not listed
 * here is refused, and a redirect that does not match the client's rule is
 * refused before any code is issued (no open redirect).
 *
 * Pure TypeScript with no imports: the web app reuses this file for the
 * consent page, so it must not touch Deno APIs.
 */

export const CLAUDE_APPS_CLIENT_ID = 'https://claude.ai/oauth/mcp-oauth-client-metadata';
export const CLAUDE_APPS_REDIRECT_URI = 'https://claude.ai/api/mcp/auth_callback';
export const CLAUDE_CODE_CLIENT_ID = 'https://claude.ai/oauth/claude-code-client-metadata';

/** Claude Code redirects to the user's own computer on any loopback port. */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1']);
const LOOPBACK_PATH = '/callback';

export type McpClientDefinition =
  | {
      clientId: typeof CLAUDE_APPS_CLIENT_ID;
      name: 'Claude';
      redirect: { kind: 'exact'; uri: typeof CLAUDE_APPS_REDIRECT_URI };
      /** Shown on the consent page: the redirect stays with the Claude service. */
      redirectWarning: null;
    }
  | {
      clientId: typeof CLAUDE_CODE_CLIENT_ID;
      name: 'Claude Code';
      redirect: { kind: 'loopback'; path: typeof LOOPBACK_PATH };
      /** Shown on the consent page: the redirect goes to this computer. */
      redirectWarning: string;
    };

export const MCP_CLIENTS: readonly McpClientDefinition[] = [
  {
    clientId: CLAUDE_APPS_CLIENT_ID,
    name: 'Claude',
    redirect: { kind: 'exact', uri: CLAUDE_APPS_REDIRECT_URI },
    redirectWarning: null,
  },
  {
    clientId: CLAUDE_CODE_CLIENT_ID,
    name: 'Claude Code',
    redirect: { kind: 'loopback', path: LOOPBACK_PATH },
    redirectWarning:
      'Claude Code sends the approval back to a program on this computer, not to Claude.',
  },
];

/** The pinned client for a `client_id`, or null when it is not one of ours. */
export function findMcpClient(clientId: unknown): McpClientDefinition | null {
  if (typeof clientId !== 'string') return null;
  return MCP_CLIENTS.find((client) => client.clientId === clientId) ?? null;
}

/**
 * Whether `redirectUri` is allowed for the client. Claude apps must match
 * exactly. Claude Code must be plain `http` to `localhost` or `127.0.0.1`
 * on `/callback`, with any port, no userinfo, query or fragment. Look-alike
 * hosts (`localhost.example.com`, `127.0.0.1.example.com`) and `https` are
 * refused.
 */
export function redirectAllowedForClient(
  client: McpClientDefinition,
  redirectUri: unknown,
): boolean {
  if (typeof redirectUri !== 'string' || redirectUri.length === 0) return false;
  if (client.redirect.kind === 'exact') return redirectUri === client.redirect.uri;

  let url: URL;
  try {
    url = new URL(redirectUri);
  } catch {
    return false;
  }
  return (
    url.protocol === 'http:' &&
    LOOPBACK_HOSTS.has(url.hostname) &&
    url.pathname === client.redirect.path &&
    url.username === '' &&
    url.password === '' &&
    url.search === '' &&
    url.hash === '' &&
    // `redirectUri` must be the URL as written: no normalisation tricks.
    redirectUri.startsWith(`http://${url.host}${client.redirect.path}`)
  );
}

/** Issuer, unless a local stack overrides it (signoff 6). */
export const DEFAULT_MCP_ISSUER = 'https://phoenix-portal.com';

/**
 * The connector address: `<base>/functions/v1/mcp`. `base` is built from
 * SUPABASE_PUBLIC_URL (never from a request), because Claude requires the
 * resource to match the address the user pasted exactly.
 */
export function connectorAddress(publicBaseUrl: string): string {
  return `${publicBaseUrl.replace(/\/+$/, '')}/functions/v1/mcp`;
}

/** The resource metadata document's address for a connector address. */
export function resourceMetadataAddress(resource: string): string {
  return `${resource}/oauth-protected-resource`;
}
