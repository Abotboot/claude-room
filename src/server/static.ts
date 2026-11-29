import { createReadStream, existsSync, statSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { createCompressedCache, pickEncoding } from './compress';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
};

/** Resolve a URL path inside root, or null if it escapes root or does not exist. */
export function resolveStatic(root: string, urlPath: string): string | null {
  const base = resolve(root);
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath.split('?')[0] ?? '/');
  } catch {
    return null;
  }
  const rel = decoded === '/' ? 'index.html' : normalize(decoded).replace(/^([/\\])+/, '');
  const full = resolve(join(base, rel));
  if (full !== base && !full.startsWith(base + sep)) return null;
  if (!existsSync(full) || !statSync(full).isFile()) return null;
  return full;
}

const compressed = createCompressedCache();

/**
 * Sends a file from root. Text files go compressed when the browser accepts it
 * (`acceptEncoding` is the request's Accept-Encoding header).
 */
export function serveStatic(
  root: string,
  urlPath: string,
  res: ServerResponse,
  acceptEncoding?: string,
): boolean {
  const file = resolveStatic(root, urlPath);
  if (!file) return false;
  const headers = {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=3600',
  };
  const body = compressedBody(file, acceptEncoding);
  if (body) {
    res.writeHead(200, {
      ...headers,
      'content-encoding': body.encoding,
      'content-length': body.data.length,
      vary: 'accept-encoding',
    });
    res.end(body.data);
    return true;
  }
  res.writeHead(200, headers);
  createReadStream(file).pipe(res);
  return true;
}

function compressedBody(file: string, acceptEncoding: string | undefined) {
  const encoding = pickEncoding(acceptEncoding);
  if (!encoding) return null;
  try {
    const { size, mtimeMs } = statSync(file);
    const data = compressed.get(file, size, mtimeMs, encoding);
    return data ? { encoding, data } : null;
  } catch {
    // Could not read or compress it: send the file as it is.
    return null;
  }
}
