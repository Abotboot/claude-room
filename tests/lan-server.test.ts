import { mkdtempSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { SESSION_COOKIE } from '../src/server/lan-gate';
import {
  bodyDigest,
  CHALLENGE_HEADER,
  hookProof,
  newChallenge,
  PROOF_HEADER,
} from '../src/server/hook-auth';
import { startServer, type RoomServer } from '../src/server/server';
import { PRIVATE_QUESTION } from '../src/shared/privacy';
import { hooks } from './fixtures/hooks';

const TOKEN = 'phone-token-0123456789';
const SECRET = 'd'.repeat(64);
const PHONE_HOST = '192.168.1.50';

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
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: string,
): Promise<Res> =>
  new Promise((resolve, reject) => {
    const port = server?.port ?? 0;
    const req = request(
      {
        host: '127.0.0.1',
        port,
        method,
        path,
        headers: { host: `${PHONE_HOST}:${port}`, ...headers },
      },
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

const local = (method: string, path: string, body?: string, extra: Record<string, string> = {}) =>
  http(
    method,
    path,
    {
      host: `127.0.0.1:${server?.port ?? 0}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...extra,
    },
    body,
  );

const webDir = () => {
  const d = mkdtempSync(join(tmpdir(), 'claude-room-web-'));
  writeFileSync(join(d, 'index.html'), '<h1>room</h1>');
  return d;
};

/** Every client counts as "on the Wi-Fi" so tests don't depend on the machine's network. */
const startPhoneServer = (extra: { webDir?: string } = {}) =>
  startServer({ port: 0, lan: { token: TOKEN, isLoopback: () => false }, ...extra });

const login = async (): Promise<string> => {
  const res = await http('GET', `/lan?token=${TOKEN}`);
  expect(res.status).toBe(302);
  const set = res.headers['set-cookie']?.[0] ?? '';
  const value = /claude_room_session=([^;]+)/.exec(set)?.[1];
  if (!value) throw new Error('no session cookie');
  return `${SESSION_COOKIE}=${value}`;
};

const openWs = (headers: Record<string, string>): Promise<{ ok: boolean; first?: unknown }> =>
  new Promise((resolve) => {
    const port = server?.port ?? 0;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
      headers: { host: `${PHONE_HOST}:${port}`, ...headers },
    });
    ws.on('message', (m) => {
      resolve({ ok: true, first: JSON.parse(String(m)) });
      ws.close();
    });
    ws.on('error', () => resolve({ ok: false }));
    ws.on('unexpected-response', () => resolve({ ok: false }));
  });

describe('server without --lan', () => {
  it('listens on 127.0.0.1 only', async () => {
    server = await startServer({ port: 0 });
    expect(server.host).toBe('127.0.0.1');
  });

  it('refuses a non-loopback bind without the LAN gate', async () => {
    await expect(startServer({ port: 0, host: '0.0.0.0' })).rejects.toThrow(/--lan/);
  });

  it('still rejects foreign host names', async () => {
    server = await startServer({ port: 0 });
    expect((await http('GET', '/api/state')).status).toBe(403);
  });
});

describe('server with --lan: auth gate for phones', () => {
  it('asks phones without a session to scan the code', async () => {
    server = await startPhoneServer({ webDir: webDir() });
    expect((await http('GET', '/')).status).toBe(401);
    expect((await http('GET', '/api/state')).status).toBe(401);
    expect((await http('GET', '/health')).status).toBe(401);
  });

  it('rejects a wrong token and a made-up cookie', async () => {
    server = await startPhoneServer();
    expect((await http('GET', '/lan?token=wrong-token-000000')).status).toBe(403);
    expect((await http('GET', '/lan')).status).toBe(403);
    const fake = { cookie: `${SESSION_COOKIE}=made-up` };
    expect((await http('GET', '/api/state', fake)).status).toBe(401);
  });

  it('trades the token once for a session cookie and redirects to the phone view', async () => {
    server = await startPhoneServer({ webDir: webDir() });
    const res = await http('GET', `/lan?token=${TOKEN}`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/?phone=1');
    const set = String(res.headers['set-cookie']);
    expect(set).toMatch(/HttpOnly/);
    expect(set).toMatch(/SameSite=Strict/);
    expect((await http('GET', `/lan?token=${TOKEN}`)).status).toBe(403);
  });

  it('serves the page and a privacy-filtered state to a signed-in phone', async () => {
    server = await startPhoneServer({ webDir: webDir() });
    expect((await local('POST', '/event', JSON.stringify(hooks.sessionStart))).status).toBe(401);
    const cookie = await login();
    expect((await http('GET', '/', { cookie })).body).toContain('room');
    const health = await http('GET', '/health', { cookie });
    expect(health.status).toBe(200);
    // The process id is for this computer only.
    expect(JSON.parse(health.body).pid).toBeUndefined();
  });

  it('keeps phones read-only: no hook posts, config edits, history or approvals', async () => {
    server = await startPhoneServer();
    const cookie = await login();
    const json = { cookie, 'content-type': 'application/json' };
    const payload = JSON.stringify(hooks.sessionStart);
    expect((await http('POST', '/event', json, payload)).status).toBe(403);
    expect((await http('PUT', '/api/config', json, '{"version":1,"projects":{}}')).status).toBe(
      403,
    );
    expect((await http('POST', '/api/approve', json, '{}')).status).toBe(403);
    // Approve from the screen: phones can never fetch the secret, ask or answer.
    const same = { cookie, 'sec-fetch-site': 'same-origin' };
    expect((await http('GET', '/api/bootstrap', same)).status).toBe(403);
    expect((await http('GET', '/api/approvals', { cookie })).status).toBe(403);
    expect((await http('GET', `/api/hook-hello?c=${'a'.repeat(64)}`, { cookie })).status).toBe(403);
    const ask = JSON.stringify(hooks.permission);
    expect((await http('POST', '/permission', json, ask)).status).toBe(403);
    const origin = `http://${PHONE_HOST}:${server.port}`;
    const decision = JSON.stringify({
      id: 'a'.repeat(32),
      nonce: 'b'.repeat(32),
      decision: 'allow',
    });
    expect(
      (await http('POST', '/api/decision', { ...json, ...same, origin }, decision)).status,
    ).toBe(403);
    expect((await http('GET', '/api/events', { cookie })).status).toBe(403);
    expect((await http('GET', '/api/insights?days=7', { cookie })).status).toBe(403);
    expect((await http('GET', '/api/level', { cookie })).status).not.toBe(200);
  });

  it('refuses websockets without a session or from another origin', async () => {
    server = await startPhoneServer();
    expect((await openWs({})).ok).toBe(false);
    const cookie = await login();
    expect((await openWs({ cookie, origin: 'http://evil.example' })).ok).toBe(false);
    const ok = await openWs({ cookie, origin: `http://${PHONE_HOST}:${server.port}` });
    expect(ok.ok).toBe(true);
    expect(ok.first).toMatchObject({ type: 'hello' });
  });
});

describe('server with --lan: the computer itself', () => {
  const startLocal = () => startServer({ port: 0, lan: { token: TOKEN } });

  it('keeps accepting hooks and showing full detail on loopback', async () => {
    server = await startLocal();
    expect((await local('POST', '/event', JSON.stringify(hooks.sessionStart))).status).toBe(204);
    expect((await local('POST', '/event', JSON.stringify(hooks.permission))).status).toBe(204);
    const state = JSON.parse((await local('GET', '/api/state')).body);
    expect(state.agents['sess-1'].question).not.toBe(PRIVATE_QUESTION);
  });

  it('keeps the DNS-rebinding host check for loopback clients', async () => {
    server = await startLocal();
    expect((await http('GET', '/api/state')).status).toBe(403);
  });
});

describe('privacy is forced for phones', () => {
  it('redacts questions in /api/state and over the websocket', async () => {
    let phone = false;
    server = await startServer({ port: 0, lan: { token: TOKEN, isLoopback: () => !phone } });
    const port = server.port;
    // Hooks come from the computer itself; then a phone looks.
    await local('POST', '/event', JSON.stringify(hooks.sessionStart));
    await local('POST', '/event', JSON.stringify(hooks.permission));
    phone = true;
    const cookie = await login();
    const state = JSON.parse((await http('GET', '/api/state', { cookie })).body);
    expect(state.agents['sess-1'].question).toBe(PRIVATE_QUESTION);
    const hello = await openWs({ cookie, origin: `http://${PHONE_HOST}:${port}` });
    const helloState = (hello.first as { state: typeof state }).state;
    expect(helloState.agents['sess-1'].question).toBe(PRIVATE_QUESTION);
    expect(helloState.agents['sess-1'].detail).toBeNull();
  });

  it('never shows pending approvals to a phone, while the computer sees them', async () => {
    let phone = false;
    server = await startServer({
      port: 0,
      lan: { token: TOKEN, isLoopback: () => !phone },
      approvalTimeoutMs: 2_000,
      hookSecret: SECRET,
    });
    const port = server.port;
    const challenge = newChallenge();
    const body = JSON.stringify(hooks.permission);
    const waiting = local('POST', '/permission', body, {
      [CHALLENGE_HEADER]: challenge,
      [PROOF_HEADER]: hookProof(SECRET, challenge, bodyDigest(body)),
    });
    for (let i = 0; i < 50 && server.getState().bossQueue.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(server.getState().bossQueue).toEqual(['sess-1']);
    phone = true;
    const cookie = await login();
    const hello = await openWs({ cookie, origin: `http://${PHONE_HOST}:${port}` });
    expect((hello.first as { approvals: unknown[] }).approvals).toEqual([]);
    await server.close();
    server = null;
    expect((await waiting).status).toBe(204);
  });
});
