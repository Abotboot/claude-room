/** Request checks for the local server. Anything not provably same-machine is refused. */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

/** Host header check against DNS rebinding. */
export const isLocalHost = (host: string | undefined): boolean => LOCAL_HOST.test(host ?? '');

/** The Origin must be exactly this server as the browser addressed it. */
export const isSameOrigin = (origin: string | undefined, host: string | undefined): boolean =>
  isLocalHost(host) && origin === `http://${host}`;

/**
 * Browsers mark a fetch from the page itself with Sec-Fetch-Site: same-origin and never let
 * a script fake it. Plain non-browser clients send nothing and are refused (they would have to
 * forge the header on purpose: same-user local processes are trusted, see the README).
 * Sec-Fetch-Dest must be "empty" (a fetch), so a page loaded in a frame or an iframe never
 * counts (clickjacking), on top of the X-Frame-Options / frame-ancestors headers.
 */
export const isSameOriginFetch = (h: IncomingHttpHeaders): boolean =>
  h['sec-fetch-site'] === 'same-origin' && h['sec-fetch-dest'] === 'empty';

/**
 * The page gets the decision token from GET /api/bootstrap. Browsers never let another site
 * read that response (no CORS headers), and these checks refuse cross-site fetches outright.
 */
export function isBootstrapAllowed(h: IncomingHttpHeaders): boolean {
  if (!isLocalHost(h.host) || !isSameOriginFetch(h)) return false;
  return h.origin === undefined || isSameOrigin(h.origin, h.host);
}

/** A fresh random token per server launch (32 bytes, hex). */
export const newToken = (): string => randomBytes(32).toString('hex');

export function tokenMatches(expected: string, given: string | string[] | undefined): boolean {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}
