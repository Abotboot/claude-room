import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { loadConfig, saveConfig } from '../src/server/config-store';
import { startServer, type RoomServer } from '../src/server/server';

let server: RoomServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

const home = () => mkdtempSync(join(tmpdir(), 'claude-room-config-'));

const http = (
  port: number,
  method: string,
  path: string,
  body?: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: string }> =>
  new Promise((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port, method, path, headers: { host: `127.0.0.1:${port}`, ...headers } },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: data }));
      },
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });

const JSON_HEADERS = { 'content-type': 'application/json' };
const put = (port: number, body: unknown, headers: Record<string, string> = {}) =>
  http(port, 'PUT', '/api/config', JSON.stringify(body), { ...JSON_HEADERS, ...headers });

const GOOD = { version: 1, projects: { shop: { name: 'Shop Bot', shirt: '#8b6bb8', hat: 'cap' } } };

describe('config store', () => {
  it('returns an empty config when the file is missing or broken', () => {
    const dir = home();
    expect(loadConfig(join(dir, 'config.json'))).toEqual({ version: 1, projects: {} });
    writeFileSync(join(dir, 'bad.json'), '{nope');
    expect(loadConfig(join(dir, 'bad.json'))).toEqual({ version: 1, projects: {} });
    writeFileSync(join(dir, 'wrong.json'), JSON.stringify({ version: 9 }));
    expect(loadConfig(join(dir, 'wrong.json'))).toEqual({ version: 1, projects: {} });
  });

  it('saves atomically and reads back, creating the folder', () => {
    const file = join(home(), 'nested', 'config.json');
    saveConfig(file, { version: 1, projects: { app: { hat: 'none' } } });
    expect(loadConfig(file)).toEqual({ version: 1, projects: { app: { hat: 'none' } } });
    expect(readdirSync(join(file, '..')).filter((n) => n.includes('.tmp'))).toEqual([]);
  });

  it.skipIf(process.platform === 'win32')(
    'saves privately and never writes through a planted symlink',
    () => {
      const dir = home();
      const file = join(dir, 'config.json');
      const victim = join(dir, 'victim.txt');
      writeFileSync(victim, 'keep me');
      symlinkSync(victim, `${file}.tmp-${process.pid}`);
      expect(() => saveConfig(file, { version: 1, projects: {} })).toThrow(/symlink/);
      expect(readFileSync(victim, 'utf8')).toBe('keep me');
      expect(existsSync(file)).toBe(false);
      saveConfig(join(dir, 'other.json'), { version: 1, projects: {} });
      expect(statSync(join(dir, 'other.json')).mode & 0o777).toBe(0o600);
    },
  );
});

describe('config API', () => {
  it('serves the saved config and an empty one by default', async () => {
    const dir = home();
    const file = join(dir, 'config.json');
    writeFileSync(file, JSON.stringify(GOOD));
    server = await startServer({ port: 0, configFile: file });
    const res = await http(server.port, 'GET', '/api/config');
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual(GOOD);
    await server.close();
    server = await startServer({ port: 0 });
    expect(JSON.parse((await http(server.port, 'GET', '/api/config')).body)).toEqual({
      version: 1,
      projects: {},
    });
  });

  it('saves a valid config to disk and returns the cleaned version', async () => {
    const file = join(home(), 'config.json');
    server = await startServer({ port: 0, configFile: file });
    const res = await put(server.port, {
      version: 1,
      projects: { shop: { name: '  Shop Bot ', shirt: '#8B6BB8', hat: 'cap', extra: true } },
    });
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual(GOOD);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(GOOD);
    expect(server.getConfig()).toEqual(GOOD);
  });

  it('keeps the config in memory when no file is set', async () => {
    server = await startServer({ port: 0, configFile: null });
    expect((await put(server.port, GOOD)).status).toBe(200);
    expect(JSON.parse((await http(server.port, 'GET', '/api/config')).body)).toEqual(GOOD);
  });

  it('rejects invalid, oversized and non-JSON bodies', async () => {
    server = await startServer({ port: 0 });
    const port = server.port;
    expect((await put(port, { version: 1, projects: { shop: { hat: 'tophat' } } })).status).toBe(
      400,
    );
    expect((await http(port, 'PUT', '/api/config', '{nope', JSON_HEADERS)).status).toBe(400);
    const big = { version: 1, projects: { shop: { name: 'x'.repeat(70_000) } } };
    expect((await put(port, big)).status).toBe(413);
    expect((await http(port, 'PUT', '/api/config', JSON.stringify(GOOD))).status).toBe(415);
    expect(server.getConfig()).toEqual({ version: 1, projects: {} });
  });

  it('blocks other websites and non-local hosts', async () => {
    server = await startServer({ port: 0 });
    const port = server.port;
    expect((await put(port, GOOD, { origin: 'https://evil.com' })).status).toBe(403);
    expect((await put(port, GOOD, { host: 'evil.com' })).status).toBe(403);
    expect((await http(port, 'GET', '/api/config', undefined, { host: 'evil.com' })).status).toBe(
      403,
    );
    // Another page on this computer (another port) is another site.
    expect((await put(port, GOOD, { origin: `http://localhost:${port + 1}` })).status).toBe(403);
    expect((await put(port, GOOD, { origin: `http://127.0.0.1:${port}` })).status).toBe(200);
  });

  it('rejects other methods on the config path', async () => {
    server = await startServer({ port: 0 });
    expect((await http(server.port, 'DELETE', '/api/config')).status).toBe(405);
  });

  it('sends the config on connect and applies changes live', async () => {
    server = await startServer({ port: 0 });
    const port = server.port;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const messages: Array<{ type: string; config?: unknown }> = [];
    await new Promise<void>((resolve) => {
      ws.on('message', (m) => {
        messages.push(JSON.parse(String(m)));
        if (messages.some((x) => x.type === 'config')) resolve();
      });
      ws.on('open', () => void put(port, GOOD));
    });
    ws.close();
    expect(messages[0]).toMatchObject({ type: 'hello', config: { version: 1, projects: {} } });
    expect(messages.find((m) => m.type === 'config')?.config).toEqual(GOOD);
  });
});
