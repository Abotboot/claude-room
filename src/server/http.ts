import type { IncomingMessage, ServerResponse } from 'node:http';

export const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
export const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

/** Requests must name a local host (DNS rebinding guard). */
export const isLocalHost = (req: IncomingMessage) => LOCAL_HOST.test(req.headers.host ?? '');
/** A browser's Origin, when sent, must be a local page too. */
export const isLocalOrigin = (req: IncomingMessage) => {
  const origin = req.headers.origin;
  return !origin || LOCAL_ORIGIN.test(origin);
};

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
