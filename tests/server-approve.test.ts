import { mkdtempSync, readFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startServer, type RoomServer, type RoomServerOptions } from '../src/server/server';
import { hooks } from './fixtures/hooks';

let server: RoomServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

interface Res {
  status: number;
  body: string;
  headers: Record<string, string | string[] | undefined>;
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
      { host: '127.0.0.1', port, method, path, headers: { host: `localhost:${port}`, ...headers } },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, body: data, headers: res.headers }),
        );
      },
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });

const origin = (port: number) => `http://localhost:${port}`;

const boot = async (opts: RoomServerOptions = {}) => {
  const home = mkdtempSync(join(tmpdir(), 'claude-room-approve-'));
  const auditFile = join(home, 'approvals.log');
  server = await startServer({ port: 0, auditFile, ...opts });
  return { port: server.port, auditFile };
};

const tokenOf = async (port: number) =>
  (JSON.parse((await http(port, 'GET', '/api/bootstrap')).body) as { token: string }).token;

/** Starts the long poll the permission hook makes; resolves when the server answers. */
const ask = (port: number, payload: unknown = hooks.permission) =>
  http(port, 'POST', '/permission', JSON.stringify(payload), {
    'content-type': 'application/json',
  });

const pendingIds = async (port: number): Promise<string[]> => {
  for (let i = 0; i < 50; i++) {
    const res = await http(port, 'GET', '/api/approvals');
    const items = JSON.parse(res.body) as Array<{ id: string }>;
    if (items.length) return items.map((x) => x.id);
    await new Promise((r) => setTimeout(r, 10));
  }
  return [];
};

const decide = (
  port: number,
  body: unknown,
  token: string,
  headers: Record<string, string> = { origin: origin(port) },
) =>
  http(port, 'POST', '/api/decision', JSON.stringify(body), {
    'content-type': 'application/json',
    'x-claude-room-token': token,
    ...headers,
  });

describe('approve from the screen', () => {
  it('hands the token only to same-origin page loads, never cached', async () => {
    const { port } = await boot();
    const ok = await http(port, 'GET', '/api/bootstrap', undefined, {
      'sec-fetch-site': 'same-origin',
    });
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.body).token).toMatch(/^[a-f0-9]{64}$/);
    expect(ok.headers['cache-control']).toBe('no-store');
    const cross = await http(port, 'GET', '/api/bootstrap', undefined, {
      origin: 'https://evil.com',
      'sec-fetch-site': 'cross-site',
    });
    expect(cross.status).toBe(403);
    const rebound = await http(port, 'GET', '/api/bootstrap', undefined, { host: 'evil.com' });
    expect(rebound.status).toBe(403);
  });

  it('allows a pending request with one click, audits it, and the agent goes back to work', async () => {
    const { port, auditFile } = await boot();
    const token = await tokenOf(port);
    const answer = ask(port);
    const [id] = await pendingIds(port);
    expect(server?.getState().bossQueue).toEqual(['sess-1']);
    expect((await decide(port, { id, decision: 'allow' }, token)).status).toBe(204);
    const res = await answer;
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ decision: 'allow' });
    expect(server?.getState().bossQueue).toEqual([]);
    expect(server?.getState().agents['sess-1']?.status).toBe('working');
    const audit = readFileSync(auditFile, 'utf8').trim().split('\n');
    expect(audit).toHaveLength(1);
    expect(JSON.parse(audit[0] ?? '')).toMatchObject({
      id,
      decision: 'allow',
      agent: 'sess-1',
      tool: 'Bash',
      detail: 'npm install left-pad',
    });
  });

  it('delivers a deny', async () => {
    const { port } = await boot();
    const token = await tokenOf(port);
    const answer = ask(port);
    const [id] = await pendingIds(port);
    expect((await decide(port, { id, decision: 'deny' }, token)).status).toBe(204);
    expect(JSON.parse((await answer).body)).toEqual({ decision: 'deny' });
  });

  it('refuses a replayed decision', async () => {
    const { port, auditFile } = await boot();
    const token = await tokenOf(port);
    const answer = ask(port);
    const [id] = await pendingIds(port);
    expect((await decide(port, { id, decision: 'deny' }, token)).status).toBe(204);
    await answer;
    expect((await decide(port, { id, decision: 'allow' }, token)).status).toBe(404);
    expect(readFileSync(auditFile, 'utf8').trim().split('\n')).toHaveLength(1);
  });

  it('refuses a bad or missing token', async () => {
    const { port } = await boot({ approvalTimeoutMs: 300 });
    const answer = ask(port);
    const [id] = await pendingIds(port);
    expect((await decide(port, { id, decision: 'allow' }, 'f'.repeat(64))).status).toBe(403);
    expect((await decide(port, { id, decision: 'allow' }, '')).status).toBe(403);
    expect((await answer).status).toBe(204);
  });

  it('refuses a wrong or missing Origin and a foreign Host even with the token', async () => {
    const { port } = await boot({ approvalTimeoutMs: 300 });
    const token = await tokenOf(port);
    const answer = ask(port);
    const [id] = await pendingIds(port);
    const body = { id, decision: 'allow' };
    expect((await decide(port, body, token, { origin: 'https://evil.com' })).status).toBe(403);
    expect((await decide(port, body, token, {})).status).toBe(403);
    expect(
      (await decide(port, body, token, { origin: 'http://evil.com', host: 'evil.com' })).status,
    ).toBe(403);
    expect((await answer).status).toBe(204);
  });

  it('rejects malformed decisions and unknown ids', async () => {
    const { port } = await boot();
    const token = await tokenOf(port);
    expect((await decide(port, { id: 'x', decision: 'allow' }, token)).status).toBe(400);
    expect(
      (
        await http(port, 'POST', '/api/decision', '{nope', {
          origin: origin(port),
          'x-claude-room-token': token,
        })
      ).status,
    ).toBe(400);
    expect((await decide(port, { id: 'a'.repeat(32), decision: 'allow' }, token)).status).toBe(404);
  });

  it('times out with no answer so Claude falls back to the terminal', async () => {
    const { port } = await boot({ approvalTimeoutMs: 100 });
    const res = await ask(port);
    expect(res.status).toBe(204);
    expect(res.body).toBe('');
    expect(JSON.parse((await http(port, 'GET', '/api/approvals')).body)).toEqual([]);
  });

  it('ends the wait when the boss answers in the terminal instead', async () => {
    const { port } = await boot();
    const answer = ask(port);
    await pendingIds(port);
    await http(port, 'POST', '/event', JSON.stringify(hooks.editEnd), {
      'content-type': 'application/json',
    });
    expect((await answer).status).toBe(204);
  });

  it('only accepts permission requests from the hook, not from web pages', async () => {
    const { port } = await boot();
    const fromPage = await http(port, 'POST', '/permission', JSON.stringify(hooks.permission), {
      origin: 'http://localhost:1',
    });
    expect(fromPage.status).toBe(403);
    expect((await ask(port, hooks.editStart)).status).toBe(400);
    expect((await ask(port, { nope: 1 })).status).toBe(400);
  });

  it('streams pending approvals to the page', async () => {
    const { port } = await boot({ approvalTimeoutMs: 300 });
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const got = new Promise<{ items: Array<{ detail: string }> }>((resolve) => {
      ws.on('message', (m) => {
        const msg = JSON.parse(String(m));
        if (msg.type === 'hello') expect(msg.approvals).toEqual([]);
        if (msg.type === 'approvals' && msg.items.length) resolve(msg);
      });
      ws.on('open', () => void ask(port));
    });
    expect((await got).items[0]?.detail).toBe('npm install left-pad');
    ws.close();
  });

  it('fails closed when the audit log cannot be written', async () => {
    const { port } = await boot({ auditFile: join('/nonexistent-dir', 'x', 'approvals.log') });
    const token = await tokenOf(port);
    const answer = ask(port);
    const [id] = await pendingIds(port);
    expect((await decide(port, { id, decision: 'allow' }, token)).status).toBe(500);
    await server?.close();
    server = null;
    expect((await answer).status).toBe(204);
  });
});
