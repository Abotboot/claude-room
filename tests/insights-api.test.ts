import { mkdtempSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CACHE_MS,
  computeInsights,
  DAY_LIMIT,
  MAX_DAYS,
  parseInsightsQuery,
} from '../src/server/insights-api';
import { startServer, type RoomServer } from '../src/server/server';
import { openJsonlStore } from '../src/server/store/jsonl';
import type { EventStore } from '../src/server/store/types';
import { emptyBook, recordSpend } from '../src/shared/cost-book';
import { toRoomEvent } from '../src/shared/events';
import type { Insights } from '../src/shared/insights';
import { hooks, withSession } from './fixtures/hooks';
import { fakeClock } from './helpers/github-fakes';
import { githubOff } from '../src/shared/github';

const q = (s: string) => parseInsightsQuery(new URLSearchParams(s));

describe('parseInsightsQuery', () => {
  it('defaults to 7 days and takes 1 to 14', () => {
    expect(q('')).toEqual({ ok: true, days: 7 });
    expect(q('days=1')).toEqual({ ok: true, days: 1 });
    expect(q(`days=${MAX_DAYS}`)).toEqual({ ok: true, days: MAX_DAYS });
  });

  it('refuses junk', () => {
    for (const bad of ['days=0', 'days=15', 'days=abc', 'days=-1', 'days=1.5', 'days=9999'])
      expect(q(bad).ok).toBe(false);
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

const newStore = () => openJsonlStore(join(mkdtempSync(join(tmpdir(), 'cr-ins-')), 'e.jsonl'));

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

const NOW = new Date(2026, 10, 25, 12).getTime();
const DAY = 24 * 60 * 60_000;

describe('GET /api/insights', () => {
  it('is unavailable without a store and refuses bad days', async () => {
    server = await startServer({ port: 0 });
    expect((await http(server.port, 'GET', '/api/insights')).status).toBe(503);
    await server.close();
    store = newStore();
    server = await startServer({ port: 0, store });
    expect((await http(server.port, 'GET', '/api/insights?days=99')).status).toBe(400);
  });

  it('counts this week against the week before, cached for a minute', async () => {
    let clock = NOW - 8 * DAY;
    store = newStore();
    server = await startServer({ port: 0, store, now: () => clock, tickMs: 60_000 });
    // The week before: one session.
    expect((await post(server.port, hooks.sessionStart)).status).toBe(204);
    clock = NOW - DAY;
    const api = withSession(hooks.sessionStart, 'sess-2', '/home/dev/api');
    for (const p of [
      api,
      withSession(hooks.bashStart, 'sess-2', '/home/dev/api'),
      hooks.bashFail,
    ]) {
      clock += 60_000;
      expect((await post(server.port, p)).status).toBe(204);
    }
    clock = NOW;
    const res = await http(server.port, 'GET', '/api/insights?days=7');
    expect(res.status).toBe(200);
    const body = JSON.parse(res.body) as Insights;
    expect(body.days).toBe(7);
    expect(body.daily).toHaveLength(7);
    expect(body.week).toMatchObject({ sessions: 2, events: 3, failures: 1, prsMerged: null });
    expect(body.before).toMatchObject({ sessions: 1, events: 1 });
    expect(body.failing).toEqual([{ text: '$ npm test', count: 1 }]);
    expect(body.github).toBe(false);

    // A minute's cache: new events show after it runs out.
    await post(server.port, withSession(hooks.bashStart, 'sess-3', '/home/dev/web'));
    const cached = JSON.parse((await http(server.port, 'GET', '/api/insights')).body) as Insights;
    expect(cached.week.sessions).toBe(2);
    clock += CACHE_MS;
    const fresh = JSON.parse((await http(server.port, 'GET', '/api/insights')).body) as Insights;
    expect(fresh.week.sessions).toBe(3);
  });

  it('says when GitHub is on (pull requests merged are counted then)', async () => {
    store = newStore();
    server = await startServer({
      port: 0,
      store,
      github: { source: { load: () => Promise.resolve(githubOff()) }, clock: fakeClock() },
    });
    const body = JSON.parse((await http(server.port, 'GET', '/api/insights')).body) as Insights;
    expect(body.github).toBe(true);
    expect(body.week.prsMerged).toBe(0);
  });

  it('is for this computer only: another site cannot read it', async () => {
    store = newStore();
    server = await startServer({ port: 0, store });
    const res = await new Promise<number>((resolve, reject) => {
      const req = request(
        {
          host: '127.0.0.1',
          port: server?.port,
          path: '/api/insights',
          headers: { host: `127.0.0.1:${server?.port}`, origin: 'http://evil.example' },
        },
        (r) => {
          r.resume();
          resolve(r.statusCode ?? 0);
        },
      );
      req.on('error', reject);
      req.end();
    });
    expect(res).toBe(403);
  });
});

describe('computeInsights', () => {
  it('uses the cost book and marks a too-busy day as partial', () => {
    const e = toRoomEvent(hooks.bashStart, NOW - 60_000);
    if (!e) throw new Error('bad fixture');
    const fake: EventStore = {
      kind: 'jsonl',
      append: () => {},
      range: (from, to, limit) => ({
        events: e.at >= from && e.at <= to ? [e] : [],
        truncated: limit === DAY_LIMIT && e.at >= from && e.at <= to,
      }),
      toolCounts: () => ({}),
      prune: () => 0,
      close: () => {},
    };
    const book = recordSpend(emptyBook(), '2026-11-25', [{ id: 'a', project: 'shop', usd: 2 }]);
    const s = computeInsights({ store: fake, book: () => book, github: false }, NOW, 7);
    expect(s.partial).toBe(true);
    expect(s.costByProject).toEqual([{ project: 'shop', usd: 2 }]);
    expect(s.week.costUsd).toBe(2);
    expect(s.before).toBeNull();
    const none = computeInsights({ store: fake, book: () => null, github: false }, NOW, 7);
    expect(none.week.costUsd).toBeNull();
  });

  it('reads both windows in one pass when the store can', () => {
    const e = toRoomEvent(hooks.bashStart, NOW - 60_000);
    if (!e) throw new Error('bad fixture');
    const calls: number[] = [];
    const fake: EventStore = {
      kind: 'jsonl',
      append: () => {},
      range: () => {
        throw new Error('range() should not be called once per day');
      },
      ranges: (spans, limit) => {
        calls.push(spans.length);
        expect(limit).toBe(DAY_LIMIT);
        return spans.map((sp) => ({
          events: e.at >= sp.from && e.at <= sp.to ? [e] : [],
          truncated: false,
        }));
      },
      toolCounts: () => ({}),
      prune: () => 0,
      close: () => {},
    };
    const s = computeInsights({ store: fake, book: () => null, github: false }, NOW, 7);
    expect(calls).toEqual([14]);
    expect(s.partial).toBe(false);
    expect(s.week.events).toBe(1);
  });
});
