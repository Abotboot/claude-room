import type { IncomingMessage, ServerResponse } from 'node:http';

export const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
/** Requests must name a local host (DNS rebinding guard). */
export const isLocalHost = (req: IncomingMessage) => LOCAL_HOST.test(req.headers.host ?? '');
/**
 * A browser's Origin, when sent, must be exactly this server as the page addressed it
 * (http://<Host>). Pages on other localhost ports are other sites.
 */
export const isSameOriginOrNone = (req: IncomingMessage) => {
  const { origin, host } = req.headers;
  return !origin || (!!host && origin.toLowerCase() === `http://${host.toLowerCase()}`);
};

/**
 * A browser read started by another site: a Sec-Fetch-Site other than same-origin (or none, a
 * typed address), or a foreign Origin. Browsers already hide the answer from that site (no CORS
 * headers); refusing outright also stops side channels such as timing or size probes.
 */
export const isCrossSiteRead = (req: IncomingMessage): boolean => {
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return true;
  return !isSameOriginOrNone(req);
};

/** Sent on every response: never framed (clickjacking), never content-sniffed. */
export const SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ['x-frame-options', 'DENY'],
  // Only our own files run (no inline or injected scripts). Pixi loads images in blob: workers and draws to blob:/data: images;
  // styles include element style attributes set from code. Nothing may be framed or posted away.
  [
    'content-security-policy',
    [
      "default-src 'self'",
      // No eval: the page loads Pixi's no-eval build (pixi.js/unsafe-eval).
      "script-src 'self'",
      "worker-src 'self' blob:",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      "connect-src 'self'",
      "media-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
    ].join('; '),
  ],
  ['x-content-type-options', 'nosniff'],
  ['referrer-policy', 'no-referrer'],
];

export const isJson = (req: IncomingMessage) =>
  /^application\/json\b/i.test(req.headers['content-type'] ?? '');

/**
 * Hook posts come from Node, never a browser: a JSON content type (a cross-site form or
 * simple fetch cannot send one without a CORS preflight) and no Origin at all.
 * Returns the status to refuse with, or 0.
 */
export const isHookPost = (req: IncomingMessage): number =>
  req.headers.origin !== undefined ? 403 : isJson(req) ? 0 : 415;

export class BodyTooLarge extends Error {}

export function readBody(req: IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new BodyTooLarge());
        req.resume();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** Parse a JSON body; null when it is not JSON. Throws BodyTooLarge past the limit. */
export async function parseJsonBody(req: IncomingMessage, limit: number): Promise<unknown> {
  const text = await readBody(req, limit);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export const send = (
  res: ServerResponse,
  status: number,
  body?: unknown,
  headers: Record<string, string> = {},
) => {
  if (res.headersSent) return;
  if (body === undefined) {
    res.writeHead(status, headers).end();
    return;
  }
  res
    .writeHead(status, { 'content-type': 'application/json', ...headers })
    .end(JSON.stringify(body));
};

/** Reads and JSON-parses a body; answers 413/400 itself and returns null on failure. */
export async function readJson(
  req: IncomingMessage,
  res: ServerResponse,
  limit: number,
): Promise<{ value: unknown } | null> {
  try {
    return { value: JSON.parse(await readBody(req, limit)) as unknown };
  } catch (err) {
    send(res, err instanceof BodyTooLarge ? 413 : 400, { error: 'invalid body' });
    return null;
  }
}
