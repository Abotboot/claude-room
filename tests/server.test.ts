import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startServer, type RoomServer } from '../src/server/server';
import { hooks } from './fixtures/hooks';
import { assistantLine, todoWriteUse } from './fixtures/transcript';

const waitFor = async (ok: () => boolean, ms = 2_000) => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

let server: RoomServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

const webDir = () => {
  const d = mkdtempSync(join(tmpdir(), 'claude-room-web-'));
  writeFileSync(join(d, 'index.html'), '<h1>room</h1>');
  writeFileSync(join(d, 'app.js'), 'console.log(1)');
  return d;
};

interface Res {
  status: number;
  body: string;
  type: string | undefined;
}

const http = (
  port: number,
  method: string,
  path: string,
  body?: string,
  headers: Record<string, string> = {},
): Promise<Res> =>
  new Promise((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port, method, path, headers: { host: `127.0.0.1:${port}`, ...headers } },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, body: data, type: res.headers['content-type'] }),
        );
      },
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });

const post = (port: number, payload: unknown) =>
  http(port, 'POST', '/event', JSON.stringify(payload), { 'content-type': 'application/json' });

describe('server', () => {
  it('reports health', async () => {
    server = await startServer({ port: 0 });
    const res = await http(server.port, 'GET', '/health');
    expect(JSON.parse(res.body)).toMatchObject({
      ok: true,
      name: 'claude-room',
      background: false,
    });
  });

  it('reports a background office on /health', async () => {
    server = await startServer({ port: 0, background: true });
    const res = await http(server.port, 'GET', '/health');
    expect(JSON.parse(res.body)).toMatchObject({ ok: true, background: true });
    // Told to this computer so `claude-room stop` can check its server.json is for this office.
    expect(JSON.parse(res.body).pid).toBe(process.pid);
  });

  it('accepts hook events and updates state', async () => {
    server = await startServer({ port: 0 });
    expect((await post(server.port, hooks.sessionStart)).status).toBe(204);
    expect((await post(server.port, hooks.permission)).status).toBe(204);
    const state = JSON.parse((await http(server.port, 'GET', '/api/state')).body);
    expect(state.bossQueue).toEqual(['sess-1']);
  });

  it('carries a capped, redacted code detail to clients', async () => {
    server = await startServer({ port: 0 });
    const key = ['sk-', 'proj-', 'Ab3dEf6hIj9kLm2nOp5qRs8t'].join('');
    const content = `API_KEY=${key}\n${'x'.repeat(50_000)}`;
    const res = await post(server.port, {
      ...hooks.editStart,
      tool_name: 'Write',
      tool_input: { file_path: '/home/dev/shop/.env', content },
    });
    expect(res.status).toBe(204);
    const state = await http(server.port, 'GET', '/api/state');
    expect(state.body).not.toContain('Ab3dEf');
    const detail = JSON.parse(state.body).agents['sess-1'].detail;
    expect(detail).toMatchObject({ kind: 'write', file: '/home/dev/shop/.env', truncated: true });
    expect(detail.content.length).toBeLessThanOrEqual(2_048);
  });

  it('rejects bad JSON and invalid payloads', async () => {
    server = await startServer({ port: 0 });
    const json = { 'content-type': 'application/json' };
    expect((await http(server.port, 'POST', '/event', '{nope', json)).status).toBe(400);
    expect((await post(server.port, { hello: 1 })).status).toBe(400);
  });

  it('rejects oversized bodies', async () => {
    server = await startServer({ port: 0, maxBodyBytes: 100 });
    const res = await post(server.port, { ...hooks.prompt, prompt: 'x'.repeat(500) });
    expect(res.status).toBe(413);
  });

  it('blocks non-local Host headers (DNS rebinding)', async () => {
    server = await startServer({ port: 0 });
    const res = await http(server.port, 'GET', '/api/state', undefined, { host: 'evil.com' });
    expect(res.status).toBe(403);
  });

  it('streams state and events over WebSocket', async () => {
    server = await startServer({ port: 0 });
    const port = server.port;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const messages: Array<{ type: string }> = [];
    await new Promise<void>((resolve) => {
      ws.on('message', (m) => {
        messages.push(JSON.parse(String(m)));
        if (messages.some((x) => x.type === 'event')) resolve();
      });
      ws.on('open', () => void post(port, hooks.editStart));
    });
    ws.close();
    expect(messages[0]?.type).toBe('hello');
    const event = messages.find((m) => m.type === 'event') as unknown as {
      entry: { text: string; agentName: string };
    };
    expect(event.entry).toMatchObject({ text: 'Editing auth.service.ts', agentName: 'shop' });
  });

  it('redacts secrets before they reach state, log or the browser', async () => {
    server = await startServer({ port: 0 });
    const port = server.port;
    const secret = ['gh', 'p_', 'aB1cD2eF3gH4iJ5kL6mN7oP8qR9sT0uV1wX2'].join('');
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const raw: string[] = [];
    await new Promise<void>((resolve) => {
      ws.on('message', (m) => {
        raw.push(String(m));
        if (raw.some((x) => x.includes('"type":"event"'))) resolve();
      });
      ws.on(
        'open',
        () =>
          void post(port, {
            ...hooks.bashStart,
            tool_input: { command: `GITHUB_TOKEN=${secret} gh pr list` },
          }),
      );
    });
    ws.close();
    expect(raw.join('\n')).not.toContain(secret);
    expect((await http(port, 'GET', '/api/state')).body).not.toContain(secret);
  });

  it('broadcasts a note when an agent sends a message', async () => {
    server = await startServer({ port: 0 });
    const port = server.port;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const messages: Array<{ type: string; note?: unknown }> = [];
    await new Promise<void>((resolve) => {
      ws.on('message', (m) => {
        messages.push(JSON.parse(String(m)));
        if (messages.some((x) => x.type === 'note')) resolve();
      });
      ws.on('open', () => void post(port, hooks.sendMessage));
    });
    ws.close();
    const note = messages.find((m) => m.type === 'note');
    expect(note?.note).toMatchObject({ fromId: 'sess-1', toId: null, recipient: 'researcher' });
  });

  it('rejects WebSocket connections from other websites', async () => {
    server = await startServer({ port: 0 });
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, {
      headers: { origin: 'https://evil.com' },
    });
    const code = await new Promise<number>((resolve) => {
      ws.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
      ws.on('open', () => resolve(101));
    });
    expect(code).toBe(403);
  });

  it('serves the web app and blocks path traversal', async () => {
    server = await startServer({ port: 0, webDir: webDir() });
    const index = await http(server.port, 'GET', '/');
    expect(index.body).toBe('<h1>room</h1>');
    expect(index.type).toMatch(/text\/html/);
    expect((await http(server.port, 'GET', '/app.js')).type).toMatch(/javascript/);
    expect((await http(server.port, 'GET', '/../../etc/passwd')).body).not.toContain('root:');
    expect((await http(server.port, 'GET', '/missing')).status).toBe(404);
  });

  it('cleans up with tick', async () => {
    let now = 1_000;
    server = await startServer({ port: 0, now: () => now, tickMs: 10 });
    await post(server.port, hooks.sessionStart);
    await post(server.port, hooks.sessionEnd);
    now += 60_000;
    await new Promise((r) => setTimeout(r, 50));
    expect(Object.keys(server.getState().agents)).toEqual([]);
  });

  it('reads model, usage and todos from transcripts under the projects root', async () => {
    const root = mkdtempSync(join(tmpdir(), 'claude-room-projects-'));
    mkdirSync(join(root, 'p'));
    const file = join(root, 'p', 'sess-1.jsonl');
    const todos = [{ content: 'Ship it', status: 'in_progress' }];
    writeFileSync(
      file,
      `${assistantLine({ model: 'claude-opus-4-5', input: 5, content: [todoWriteUse(todos)] })}\n`,
    );
    server = await startServer({ port: 0, transcripts: { root, debounceMs: 0 } });
    await post(server.port, { ...hooks.sessionStart, transcript_path: file });
    await waitFor(() => server?.getState().agents['sess-1']?.model === 'claude-opus-4-5');
    expect(server.getState().agents['sess-1']).toMatchObject({
      usage: { input: 5 },
      todos: [{ id: 'Ship it', text: 'Ship it', status: 'in_progress' }],
    });
  });

  it('never reads transcripts when no projects root is configured', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'claude-room-projects-'));
    const file = join(dir, 'sess-1.jsonl');
    writeFileSync(file, `${assistantLine({ model: 'claude-opus-4-5' })}\n`);
    server = await startServer({ port: 0 });
    await post(server.port, { ...hooks.sessionStart, transcript_path: file });
    await new Promise((r) => setTimeout(r, 50));
    expect(server.getState().agents['sess-1']?.model).toBeNull();
  });
});

describe('reads from other sites', () => {
  it('refuses /api reads another site starts, and keeps the page, typed addresses and tools', async () => {
    server = await startServer({ port: 0 });
    const p = server.port;
    const crossSite = { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'no-cors' };
    expect((await http(p, 'GET', '/api/state', undefined, crossSite)).status).toBe(403);
    expect(
      (await http(p, 'GET', '/api/state', undefined, { 'sec-fetch-site': 'same-site' })).status,
    ).toBe(403);
    const foreign = { origin: 'http://localhost:3000' };
    expect((await http(p, 'GET', '/api/config', undefined, foreign)).status).toBe(403);
    const page = { 'sec-fetch-site': 'same-origin', origin: `http://127.0.0.1:${p}` };
    expect((await http(p, 'GET', '/api/state', undefined, page)).status).toBe(200);
    expect(
      (await http(p, 'GET', '/api/state', undefined, { 'sec-fetch-site': 'none' })).status,
    ).toBe(200);
    expect((await http(p, 'GET', '/api/state')).status).toBe(200);
    // Health stays open for the doctor and the hooks.
    expect((await http(p, 'GET', '/health', undefined, crossSite)).status).toBe(200);
  });
});

describe('websocket frames from clients', () => {
  it('closes a socket that sends a big frame, since clients only listen', async () => {
    server = await startServer({ port: 0 });
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
    await new Promise((r) => ws.once('message', r));
    const closed = new Promise<number>((r) => ws.once('close', (code) => r(code)));
    ws.send('x'.repeat(64 * 1024));
    // 1009 (message too big); Windows may reset the connection before the close frame (1006).
    expect([1009, 1006]).toContain(await closed);
  });
});
