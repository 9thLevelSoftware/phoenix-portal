/**
 * Connector token helpers (issue #1558, phase 2). Tokens are random opaque
 * strings, never JWTs, so the database API and the other Edge Functions
 * reject them. Only SHA-256 hashes are stored (phase 1 table `mcp_tokens`).
 *
 * Pure Web Crypto, no imports beyond the platform.
 */

/** 32 random bytes, base64url without padding: 43 characters. */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
/** RFC 7636 code_verifier: 43 to 128 unreserved characters. */
const VERIFIER_RE = /^[A-Za-z0-9._~-]{43,128}$/;
/** An S256 code_challenge is 32 bytes, base64url, 43 characters. */
const CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/;

export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** A new opaque token for a code, access token or refresh token. */
export function generateConnectorToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export function isConnectorTokenFormat(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_RE.test(value);
}

export function isPkceVerifierFormat(value: unknown): value is string {
  return typeof value === 'string' && VERIFIER_RE.test(value);
}

export function isPkceChallengeFormat(value: unknown): value is string {
  return typeof value === 'string' && CHALLENGE_RE.test(value);
}

/** Lower-case hex SHA-256; the form `mcp_tokens.token_hash` stores. */
export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * S256 challenge for a verifier. The comparison with the stored challenge
 * happens in SQL (`exchange_mcp_code`, with IS DISTINCT FROM), so this only
 * has to be exact.
 */
export async function pkceS256Challenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64UrlEncode(new Uint8Array(digest));
}
