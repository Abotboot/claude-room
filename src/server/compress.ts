import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

/**
 * Compressed copies of the web app's text files (the page script is ~650 KB raw, ~200 KB
 * compressed). Each file is compressed once per version and kept in memory.
 */

export type Encoding = 'br' | 'gzip';

const TEXT = new Set(['.html', '.js', '.css', '.json', '.svg']);
/** Never compress huge files into memory (the web app's biggest is well under this). */
const MAX_BYTES = 8 * 1024 * 1024;
/** Enough for every text file of the web app; older entries are dropped first. */
const MAX_ENTRIES = 64;

export const compressible = (file: string): boolean => TEXT.has(extname(file).toLowerCase());

/** The best encoding the browser accepts (brotli, then gzip), or null for none. */
export function pickEncoding(accept: string | undefined): Encoding | null {
  if (!accept) return null;
  const allowed = new Set(
    accept
      .toLowerCase()
      .split(',')
      .map((part) => part.trim().split(';'))
      .filter(([, q]) => !/^\s*q\s*=\s*0(\.0*)?\s*$/.test(q ?? ''))
      .map(([name]) => (name ?? '').trim()),
  );
  if (allowed.has('br')) return 'br';
  if (allowed.has('gzip')) return 'gzip';
  return null;
}

export function compress(data: Buffer, encoding: Encoding): Buffer {
  return encoding === 'br'
    ? brotliCompressSync(data, {
        params: {
          [constants.BROTLI_PARAM_QUALITY]: 9,
          [constants.BROTLI_PARAM_SIZE_HINT]: data.length,
        },
      })
    : gzipSync(data, { level: 9 });
}

export interface CompressedCache {
  /** The compressed file, or null when it should be sent as is. */
  get(file: string, size: number, mtimeMs: number, encoding: Encoding): Buffer | null;
}

export function createCompressedCache(
  read: (file: string) => Buffer = (file) => readFileSync(file),
): CompressedCache {
  let entries = new Map<string, Buffer>();
  return {
    get(file, size, mtimeMs, encoding) {
      if (!compressible(file) || size > MAX_BYTES) return null;
      const key = `${encoding}:${mtimeMs}:${size}:${file}`;
      const hit = entries.get(key);
      if (hit) return hit;
      const out = compress(read(file), encoding);
      const kept = [...entries].slice(-(MAX_ENTRIES - 1));
      entries = new Map([...kept, [key, out]]);
      return out;
    },
  };
}
