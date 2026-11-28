import { randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Phone view on the same Wi-Fi (opt-in with --lan). Loopback clients are trusted as before;
 * every other client must present the one-time access token once, then carries a session cookie.
 */

export const SESSION_COOKIE = 'claude_room_session';
export const LOGIN_PATH = '/lan';
export const DEFAULT_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const DEFAULT_MAX_FAILURES = 20;
const MAX_COOKIE_HEADER = 4096;
const MAX_SESSION_LENGTH = 128;

const IPV4_LOOPBACK = /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;

export function isLoopbackAddress(addr: string | undefined): boolean {
  if (!addr) return false;
  if (addr === '::1') return true;
  const v4 = addr.startsWith('::ffff:') ? addr.slice(7) : addr;
  return IPV4_LOOPBACK.test(v4);
}

export const newAccessToken = (): string => randomBytes(16).toString('base64url');

export function readCookie(header: string | undefined, name: string): string | null {
  if (!header || header.length > MAX_COOKIE_HEADER) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0 || part.slice(0, eq).trim() !== name) continue;
    const value = part.slice(eq + 1).trim();
    return value.length > 0 && value.length <= MAX_SESSION_LENGTH ? value : null;
  }
  return null;
}

export const sessionCookie = (session: string, maxAgeSec: number): string =>
  `${SESSION_COOKIE}=${session}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}`;

/** A browser's Origin, when sent, must be the page this host served. */
export function sameOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true;
  return !!host && origin.toLowerCase() === `http://${host.toLowerCase()}`;
}

const READ_ONLY_API = new Set(['/api/state', '/api/config', '/health']);

/**
 * Phones are read-only viewers: static files, the live state and config. No hook posts,
 * no config edits, no raw event history and no approve-from-screen.
 */
export function lanRouteAllowed(method: string | undefined, url: string): boolean {
  if (method !== 'GET') return false;
  const path = url.split('?')[0] ?? '';
  if (path.startsWith('/api/')) return READ_ONLY_API.has(path);
  return true;
}

export interface LanGateOptions {
  readonly token: string;
  readonly now?: () => number;
  readonly sessionTtlMs?: number;
  readonly maxFailures?: number;
}

export interface LanGate {
  /** Trades the one-time token for a session id, or null. The token works once. */
  exchange(token: string | null): string | null;
  isValid(session: string | null): boolean;
  readonly sessionTtlMs: number;
}

export const MIN_TOKEN_LENGTH = 16;

function tokensMatch(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createLanGate(opts: LanGateOptions): LanGate {
  if (opts.token.length < MIN_TOKEN_LENGTH) throw new Error('LAN access needs a random token');
  const now = opts.now ?? Date.now;
  const ttl = opts.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;
  const maxFailures = opts.maxFailures ?? DEFAULT_MAX_FAILURES;
  let used = false;
  let failures = 0;
  let session: { readonly id: string; readonly expires: number } | null = null;

  return {
    sessionTtlMs: ttl,
    exchange(token) {
      if (used || failures >= maxFailures) return null;
      if (!token || !tokensMatch(token, opts.token)) {
        failures++;
        return null;
      }
      used = true;
      session = { id: randomBytes(24).toString('base64url'), expires: now() + ttl };
      return session.id;
    },
    isValid(id) {
      if (!id || !session) return false;
      return tokensMatch(id, session.id) && session.expires > now();
    },
  };
}
