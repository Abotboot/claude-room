/** Request checks for the local server. Anything not provably same-machine is refused. */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

/** Host header check against DNS rebinding. */
export const isLocalHost = (host: string | undefined): boolean => LOCAL_HOST.test(host ?? '');

export const isLocalOrigin = (origin: string | undefined): boolean =>
  LOCAL_ORIGIN.test(origin ?? '');

/** The Origin must be exactly this server as the browser addressed it. */
export const isSameOrigin = (origin: string | undefined, host: string | undefined): boolean =>
  isLocalHost(host) && origin === `http://${host}`;

/**
 * The page gets the decision token from GET /api/bootstrap. Browsers never let another site
 * read that response (no CORS headers), and these checks refuse cross-site fetches outright.
 */
export function isBootstrapAllowed(h: IncomingHttpHeaders): boolean {
  if (!isLocalHost(h.host)) return false;
  const site = h['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return false;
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
