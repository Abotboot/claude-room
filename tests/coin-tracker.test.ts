import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  COIN_BACKFILL_DAYS,
  COIN_SAVE_MS,
  createCoinTracker,
} from '../src/server/games/coin-tracker';
import { openJsonlStore } from '../src/server/store/jsonl';
import type { EventStore } from '../src/server/store/types';
import { emptyLedger } from '../src/shared/coin-ledger';
import { COIN_RULES } from '../src/shared/coin-rules';
import { parseLedger } from '../src/shared/coin-shop';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { githubOff, type GithubView } from '../src/shared/github';
import { hooks } from './fixtures/hooks';
import { expectMode } from './helpers/mode';

const DAY = 24 * 60 * 60_000;
const NOW = new Date(2026, 10, 25, 12).getTime();
const dir = () => mkdtempSync(join(tmpdir(), 'cr-coins-'));
const ev = (at: number, payload: object): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};
const end = (session: string) => ({ ...hooks.sessionEnd, session_id: session });

let store: EventStore | null = null;
afterEach(() => {
  store?.close();
  store = null;
});

const pr = (checks: 'success' | 'pending' | 'failure'): GithubView => ({
  ...githubOff(),
  state: 'ready',
  prs: [
    {
      repo: 'me/shop',
      number: 7,
      title: 'Fix login',
      branch: 'fix/login',
      url: 'https://github.com/me/shop/pull/7',
      draft: false,
      mine: true,
      checks,
    } as GithubView['prs'][number],
  ],
});

describe('createCoinTracker', () => {
  it('counts the last week of stored work for a new ledger, never older', () => {
    store = openJsonlStore(join(dir(), 'e.jsonl'));
    store.append(ev(NOW - (COIN_BACKFILL_DAYS + 1) * DAY, end('old')));
    store.append(ev(NOW - 2 * DAY, end('recent')));
    store.append(ev(NOW - DAY, end('yesterday')));
    const t = createCoinTracker({ file: null, store, now: () => NOW, github: false });
    expect(t.view().earned).toBe(2 * COIN_RULES.session.coins);
  });

  it('saves a private, valid file and starts from it again', () => {
    const file = join(dir(), 'coins.json');
    let now = NOW;
    const t = createCoinTracker({ file, store: null, now: () => now, github: false });
    t.add(ev(NOW, end('a')));
    t.tick();
    expect(existsSync(file)).toBe(false);
    now += COIN_SAVE_MS;
    t.tick();
    expectMode(file, 0o600);
    expect(parseLedger(JSON.parse(readFileSync(file, 'utf8')))?.earned).toBe(5);
    const again = createCoinTracker({ file, store: null, now: () => now, github: false });
    expect(again.view().earned).toBe(5);
  });

  it('only folds stored events after the saved ledger', () => {
    const file = join(dir(), 'coins.json');
    writeFileSync(file, JSON.stringify({ ...emptyLedger(), until: NOW - DAY, earned: 40 }));
    store = openJsonlStore(join(dir(), 'e.jsonl'));
    store.append(ev(NOW - 2 * DAY, end('counted-before')));
    store.append(ev(NOW - 60_000, end('new')));
    const t = createCoinTracker({ file, store, now: () => NOW, github: false });
    expect(t.view().earned).toBe(45);
  });

  it('starts over from history when the file is broken', () => {
    const file = join(dir(), 'coins.json');
    writeFileSync(file, '{"earned": "lots"}');
    const t = createCoinTracker({ file, store: null, now: () => NOW, github: false });
    expect(t.view().balance).toBe(0);
  });

  it('saves a purchase at once and refuses a second one', () => {
    const file = join(dir(), 'coins.json');
    writeFileSync(file, JSON.stringify({ ...emptyLedger(), earned: 30 }));
    const t = createCoinTracker({ file, store: null, now: () => NOW, github: false });
    expect(t.buy('plant-palm').ok).toBe(true);
    expect(parseLedger(JSON.parse(readFileSync(file, 'utf8')))?.owned).toEqual(['plant-palm']);
    expect(t.buy('plant-palm')).toEqual({ ok: false, error: 'owned' });
    expect(t.buy('plant-sunflower')).toEqual({ ok: false, error: 'funds' });
    expect(t.use('plant', null).ok).toBe(true);
    expect(t.view().using).toEqual({});
  });

  it('pays for checks that turn green, only with GitHub on', () => {
    const on = createCoinTracker({ file: null, store: null, now: () => NOW, github: true });
    on.github(pr('success'));
    expect(on.view().earned).toBe(0);
    on.github(pr('pending'));
    on.github(pr('success'));
    on.github(pr('failure'));
    on.github(pr('success'));
    expect(on.view().earned).toBe(COIN_RULES.ci.coins);
    const off = createCoinTracker({ file: null, store: null, now: () => NOW, github: false });
    off.github(pr('pending'));
    off.github(pr('success'));
    expect(off.view().earned).toBe(0);
  });

  it('squashes a real failure once and lists open bugs', () => {
    const t = createCoinTracker({ file: null, store: null, now: () => NOW, github: false });
    t.add(ev(NOW - 1_000, hooks.bashFail));
    const [bug] = t.bugs();
    expect(bug).toBeDefined();
    expect(t.squash(bug?.id ?? '').ok).toBe(true);
    expect(t.squash(bug?.id ?? '')).toEqual({ ok: false, error: 'squashed' });
    expect(t.bugs()).toEqual([]);
    expect(t.view().balance).toBe(COIN_RULES.bug.coins);
  });
});
