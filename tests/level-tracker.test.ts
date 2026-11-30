import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BACKFILL_DAYS,
  catchUp,
  createLevelTracker,
  daySpans,
  LEVEL_SAVE_MS,
} from '../src/server/level-tracker';
import { startServer, type RoomServer } from '../src/server/server';
import { openJsonlStore } from '../src/server/store/jsonl';
import type { EventStore } from '../src/server/store/types';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { emptyAcc, LEVEL_SLOT_MS, type LevelView } from '../src/shared/levels';
import { hooks } from './fixtures/hooks';

const DAY = 24 * 60 * 60_000;
const NOW = new Date(2026, 10, 25, 12).getTime();
const dir = () => mkdtempSync(join(tmpdir(), 'cr-lvl-'));
const ev = (at: number, payload: object): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};

let store: EventStore | null = null;
let server: RoomServer | null = null;
afterEach(async () => {
  await server?.close();
  store?.close();
  server = null;
  store = null;
  vi.restoreAllMocks();
});

/** A busy history: one event every quarter hour for `hours` hours, ending `daysAgo` days back. */
function fill(s: EventStore, daysAgo: number, hours: number): void {
  const start = NOW - daysAgo * DAY - hours * 3_600_000;
  for (let i = 0; i < hours * 4; i++) s.append(ev(start + i * LEVEL_SLOT_MS, hooks.bashStart));
}

describe('daySpans', () => {
  it('cuts a range into days, the last one short', () => {
    const spans = daySpans(0, DAY + 10);
    expect(spans).toEqual([
      { from: 0, to: DAY - 1 },
      { from: DAY, to: DAY + 10 },
    ]);
  });
});

describe('createLevelTracker', () => {
  it('starts an existing office at the level its stored history earned', () => {
    store = openJsonlStore(join(dir(), 'e.jsonl'));
    fill(store, 3, 30);
    // Older than the store keeps: not read.
    store.append(ev(NOW - (BACKFILL_DAYS + 2) * DAY, hooks.sessionStart));
    const t = createLevelTracker({ file: null, store, now: () => NOW, github: false });
    expect(t.view()).toMatchObject({ level: 2, hours: 30 });
  });

  it('adds live events, saves now and then, and picks up where it stopped', () => {
    const file = join(dir(), 'levels.json');
    store = openJsonlStore(join(dir(), 'e.jsonl'));
    let clock = NOW;
    const t = createLevelTracker({ file, store, now: () => clock, github: false });
    expect(t.view().level).toBe(1);
    t.add(ev(clock, hooks.sessionStart));
    t.tick();
    expect(() => readFileSync(file)).toThrow();
    clock += LEVEL_SAVE_MS;
    t.tick();
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { sessions: number; until: number };
    expect(saved.sessions).toBe(1);
    // Events stored while the office ran without counting (an older version) are caught up.
    store.append(ev(clock + 60 * 60_000, { ...hooks.sessionStart, session_id: 'sess-2' }));
    const again = createLevelTracker({ file, store, now: () => clock + DAY, github: false });
    expect(again.view().sessions).toBe(2);
    again.flush();
  });

  it('counts the history again when the saved file is unreadable', () => {
    const file = join(dir(), 'levels.json');
    writeFileSync(file, '{"level": "nine"}');
    store = openJsonlStore(join(dir(), 'e.jsonl'));
    store.append(ev(NOW - DAY, hooks.sessionStart));
    const t = createLevelTracker({ file, store, now: () => NOW, github: true });
    expect(t.view()).toMatchObject({ sessions: 1, prs: 0 });
  });

  it('keeps going when the history or the file cannot be used', () => {
    vi.spyOn(process, 'emitWarning').mockImplementation(() => undefined);
    const broken = {
      range: () => {
        throw new Error('disk');
      },
    } as unknown as EventStore;
    const t = createLevelTracker({
      file: join(dir(), 'missing', 'deeper', 'levels.json'),
      store: broken,
      now: () => NOW,
      github: false,
    });
    expect(t.view().level).toBe(1);
    t.add(ev(NOW, hooks.sessionStart));
    expect(() => t.flush()).not.toThrow();
    expect(process.emitWarning).toHaveBeenCalled();
  });

  it('catches up nothing without a store or from the future', () => {
    const acc = emptyAcc();
    expect(catchUp(acc, null, NOW, false)).toBe(acc);
    const later = emptyAcc({ ...acc.tally, until: NOW + 10 });
    store = openJsonlStore(join(dir(), 'e.jsonl'));
    expect(catchUp(later, store, NOW, false)).toBe(later);
  });
});

const get = (port: number, path: string, origin?: string) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const headers = { host: `127.0.0.1:${port}`, ...(origin ? { origin } : {}) };
    const req = request({ host: '127.0.0.1', port, path, headers }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: data }));
    });
    req.on('error', reject);
    req.end();
  });

describe('GET /api/level', () => {
  it('answers the level read-only and counts posted events', async () => {
    store = openJsonlStore(join(dir(), 'e.jsonl'));
    server = await startServer({ port: 0, store, levelFile: join(dir(), 'levels.json') });
    const post = (payload: object) =>
      new Promise<number>((resolve, reject) => {
        const body = JSON.stringify(payload);
        const req = request(
          {
            host: '127.0.0.1',
            port: server?.port,
            method: 'POST',
            path: '/event',
            headers: { host: `127.0.0.1:${server?.port}`, 'content-type': 'application/json' },
          },
          (res) => {
            res.resume();
            resolve(res.statusCode ?? 0);
          },
        );
        req.on('error', reject);
        req.end(body);
      });
    expect(await post(hooks.sessionStart)).toBe(204);
    const res = await get(server.port, '/api/level');
    expect(res.status).toBe(200);
    const view = JSON.parse(res.body) as LevelView;
    expect(view).toMatchObject({ level: 1, name: 'Garage', sessions: 1, prs: null });
    expect((await get(server.port, '/api/level', 'http://evil.example')).status).toBe(403);
  });
});
