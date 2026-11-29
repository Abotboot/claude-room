import { mkdtempSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseRangeQuery, MAX_LIMIT, MAX_SPAN_MS } from '../src/server/events-api';
import { startServer, type RoomServer } from '../src/server/server';
import { openJsonlStore } from '../src/server/store/jsonl';
import type { EventStore } from '../src/server/store/types';
import { replayState } from '../src/shared/replay';
import { hooks, withSession } from './fixtures/hooks';

const q = (s: string) => parseRangeQuery(new URLSearchParams(s), 100_000_000);

describe('parseRangeQuery', () => {
  it('parses from, to and limit', () => {
    expect(q('from=10&to=20&limit=5')).toEqual({ ok: true, from: 10, to: 20, limit: 5 });
  });

  it('defaults to the last day ending now', () => {
    expect(q('')).toEqual({ ok: true, from: 13_600_000, to: 100_000_000, limit: 10_000 });
  });

  it('rejects junk, reversed and too-wide ranges', () => {
    expect(q('from=abc').ok).toBe(false);
    expect(q('from=-5&to=10').ok).toBe(false);
    expect(q('from=1.5&to=10').ok).toBe(false);
    expect(q('from=20&to=10').ok).toBe(false);
    expect(q(`from=0&to=${MAX_SPAN_MS + 1}`).ok).toBe(false);
    expect(q('from=0&to=10&limit=0').ok).toBe(false);
    expect(q(`from=0&to=10&limit=${'9'.repeat(30)}`).ok).toBe(false);
  });

  it('caps the limit', () => {
    expect(q(`from=0&to=10&limit=${MAX_LIMIT + 50}`)).toMatchObject({ limit: MAX_LIMIT });
  });
});

let server: RoomServer | null = null;
let store: EventStore | null = null;
afterEach(async () => {
  await server?.close();
  store?.close();
  server = null;
  store = null;
});

const http = (port: number, method: string, path: string, body?: string) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const headers = {
      host: `127.0.0.1:${port}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    };
    const req = request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: data }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });

const post = (port: number, payload: unknown) =>
  http(port, 'POST', '/event', JSON.stringify(payload));

describe('GET /api/employee', () => {
  it('names the project with the most tool calls in the last 30 days', async () => {
    let clock = 40 * 24 * 60 * 60_000;
    store = openJsonlStore(join(mkdtempSync(join(tmpdir(), 'cr-api-')), 'e.jsonl'));
    server = await startServer({ port: 0, store, now: () => clock, tickMs: 60_000 });
    for (const p of [
      hooks.sessionStart,
      hooks.editStart,
      withSession(hooks.sessionStart, 'sess-2', '/home/dev/api'),
      withSession(hooks.bashStart, 'sess-2', '/home/dev/api'),
      withSession(hooks.bashStart, 'sess-2', '/home/dev/api'),
    ]) {
      clock += 700;
      expect((await post(server.port, p)).status).toBe(204);
    }
    const res = await http(server.port, 'GET', '/api/employee');
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ project: 'api', tools: 2 });
  });

  it('is unavailable without a store', async () => {
    server = await startServer({ port: 0 });
    expect((await http(server.port, 'GET', '/api/employee')).status).toBe(503);
  });
});

describe('GET /api/events', () => {
  it('is unavailable without a store', async () => {
    server = await startServer({ port: 0 });
    expect((await http(server.port, 'GET', '/api/events')).status).toBe(503);
  });

  it('rejects invalid ranges', async () => {
    store = openJsonlStore(join(mkdtempSync(join(tmpdir(), 'cr-api-')), 'e.jsonl'));
    server = await startServer({ port: 0, store });
    const res = await http(server.port, 'GET', '/api/events?from=9&to=1');
    expect(res.status).toBe(400);
  });

  it('stores every accepted event and replays to the live state, minus code detail', async () => {
    let clock = 5_000;
    store = openJsonlStore(join(mkdtempSync(join(tmpdir(), 'cr-api-')), 'e.jsonl'));
    server = await startServer({ port: 0, store, now: () => clock, tickMs: 60_000 });
    const payloads = [
      hooks.sessionStart,
      hooks.prompt,
      hooks.editStart,
      hooks.permission,
      withSession(hooks.sessionStart, 'sess-2', '/home/dev/api'),
      withSession(hooks.bashStart, 'sess-2', '/home/dev/api'),
      hooks.subStart,
      hooks.subTool,
      hooks.editEnd,
      hooks.subStop,
      withSession(hooks.bashFail, 'sess-2', '/home/dev/api'),
      hooks.stop,
    ];
    for (const p of payloads) {
      clock += 700;
      expect((await post(server.port, p)).status).toBe(204);
    }
    expect((await post(server.port, { nope: true })).status).toBe(400);

    const res = await http(server.port, 'GET', `/api/events?from=0&to=${clock}`);
    expect(res.status).toBe(200);
    const body = JSON.parse(res.body) as { events: unknown[]; truncated: boolean };
    expect(body.events).toHaveLength(payloads.length);
    expect(body.truncated).toBe(false);
    // Code/command detail stays in memory only, so replay matches live with every detail cleared.
    expect(body.events.every((e) => (e as { detail: unknown }).detail === null)).toBe(true);
    const live = server.getState();
    const bare = Object.fromEntries(
      Object.entries(live.agents).map(([id, a]) => [id, { ...a, detail: null }]),
    );
    expect(replayState(body.events as never, clock)).toEqual({ ...live, agents: bare });
  });

  it('keeps accepting events when the store fails', async () => {
    const broken: EventStore = {
      kind: 'jsonl',
      append: () => {
        throw new Error('disk full');
      },
      range: () => ({ events: [], truncated: false }),
      toolCounts: () => ({}),
      prune: () => 0,
      close: () => undefined,
    };
    server = await startServer({ port: 0, store: broken });
    expect((await post(server.port, hooks.sessionStart)).status).toBe(204);
    expect(server.getState().agents['sess-1']).toBeDefined();
  });
});
