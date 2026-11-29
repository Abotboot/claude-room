import { mkdtempSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  compress,
  compressible,
  createCompressedCache,
  pickEncoding,
} from '../src/server/compress';
import { startServer, type RoomServer } from '../src/server/server';

describe('pickEncoding', () => {
  it('prefers brotli, then gzip, and honours q=0', () => {
    expect(pickEncoding('gzip, deflate, br, zstd')).toBe('br');
    expect(pickEncoding('gzip, deflate')).toBe('gzip');
    expect(pickEncoding('br;q=0, gzip;q=0.8')).toBe('gzip');
    expect(pickEncoding('br;q=0.0, gzip;q=0')).toBeNull();
    expect(pickEncoding('identity')).toBeNull();
    expect(pickEncoding('')).toBeNull();
    expect(pickEncoding(undefined)).toBeNull();
  });
});

describe('compressed cache', () => {
  it('compresses text files once per version, never images', () => {
    const read = vi.fn(() => Buffer.from('let a = 1;'.repeat(500)));
    const cache = createCompressedCache(read);
    const first = cache.get('/w/app.js', 5000, 1, 'gzip');
    expect(gunzipSync(first as Buffer).toString()).toBe('let a = 1;'.repeat(500));
    expect(cache.get('/w/app.js', 5000, 1, 'gzip')).toBe(first);
    expect(read).toHaveBeenCalledTimes(1);
    cache.get('/w/app.js', 5000, 2, 'gzip'); // a new build
    expect(read).toHaveBeenCalledTimes(2);
    expect(cache.get('/w/sprite.png', 10, 1, 'gzip')).toBeNull();
    expect(cache.get('/w/huge.js', 50 * 1024 * 1024, 1, 'gzip')).toBeNull();
  });

  it('keeps a bounded number of files', () => {
    const read = vi.fn(() => Buffer.from('x'));
    const cache = createCompressedCache(read);
    for (let i = 0; i < 70; i++) cache.get(`/w/f${i}.js`, 1, 1, 'gzip');
    cache.get('/w/f0.js', 1, 1, 'gzip');
    expect(read).toHaveBeenCalledTimes(71); // f0 was dropped and read again
    cache.get('/w/f69.js', 1, 1, 'gzip');
    expect(read).toHaveBeenCalledTimes(71);
  });

  it('round-trips both encodings and knows text from binary', () => {
    const data = Buffer.from('<svg></svg>'.repeat(100));
    expect(brotliDecompressSync(compress(data, 'br')).equals(data)).toBe(true);
    expect(compressible('/a/b.CSS')).toBe(true);
    expect(compressible('/a/b.woff2')).toBe(false);
  });
});

describe('static files over http', () => {
  let server: RoomServer | null = null;
  afterEach(async () => {
    await server?.close();
    server = null;
  });

  const fetchRaw = (port: number, path: string, encoding?: string) =>
    new Promise<{ headers: Record<string, unknown>; body: Buffer }>((resolve, reject) => {
      const headers = encoding ? { 'accept-encoding': encoding } : {};
      get({ host: '127.0.0.1', port, path, headers }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => resolve({ headers: res.headers, body: Buffer.concat(chunks) }));
      }).on('error', reject);
    });

  it('sends the page script compressed only to browsers that accept it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'claude-room-web-'));
    const script = 'export const room = "office";\n'.repeat(200);
    writeFileSync(join(dir, 'index.html'), '<h1>room</h1>');
    writeFileSync(join(dir, 'app.js'), script);
    server = await startServer({ port: 0, webDir: dir });

    const br = await fetchRaw(server.port, '/app.js', 'gzip, br');
    expect(br.headers['content-encoding']).toBe('br');
    expect(br.headers.vary).toBe('accept-encoding');
    expect(br.body.length).toBeLessThan(script.length / 4);
    expect(brotliDecompressSync(br.body).toString()).toBe(script);

    const gz = await fetchRaw(server.port, '/app.js', 'gzip');
    expect(gunzipSync(gz.body).toString()).toBe(script);

    const plain = await fetchRaw(server.port, '/app.js');
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(plain.body.toString()).toBe(script);
  });
});
