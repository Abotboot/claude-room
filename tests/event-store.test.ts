import { appendFileSync, existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { parseStoredEvent, withoutDetail } from '../src/shared/stored-event';
import { openJsonlStore } from '../src/server/store/jsonl';
import { eventStorePath, openEventStore, RETENTION_MS } from '../src/server/store/open';
import { loadSqlite, openSqliteStore } from '../src/server/store/sqlite';
import { readSpans, type EventStore } from '../src/server/store/types';
import { hooks } from './fixtures/hooks';

const ev = (payload: unknown, at: number): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};
const tmp = () => mkdtempSync(join(tmpdir(), 'claude-room-store-'));

let open: EventStore[] = [];
afterEach(() => {
  open.forEach((s) => s.close());
  open = [];
});
const track = (s: EventStore) => (open.push(s), s);

const sqlite = loadSqlite();
const impls: Array<[string, (dir: string) => EventStore]> = [
  ['jsonl', (dir) => openJsonlStore(join(dir, 'events.jsonl'))],
];
if (sqlite) impls.push(['sqlite', (dir) => openSqliteStore(sqlite, join(dir, 'events.db'))]);

describe.each(impls)('%s event store', (_name, make) => {
  it.skipIf(process.platform === 'win32')('keeps its folder private to this user', () => {
    const dir = join(tmp(), 'room');
    track(make(dir)).append(ev(hooks.sessionStart, 1));
    expect(statSync(dir).mode & 0o777).toBe(0o700);
  });

  it('appends and reads a time range in order', () => {
    const store = track(make(tmp()));
    const a = ev(hooks.sessionStart, 1_000);
    const b = ev(hooks.prompt, 2_000);
    const c = ev(hooks.editStart, 3_000);
    [a, b, c].forEach((e) => store.append(e));
    expect(store.range(0, 10_000).events).toEqual([a, b, withoutDetail(c)]);
    expect(store.range(2_000, 2_999).events).toEqual([b]);
    expect(store.range(3_001, 4_000).events).toEqual([]);
  });

  it('reads several ranges at once, each like range()', () => {
    const store = track(make(tmp()));
    [1_000, 2_000, 2_000, 5_000].forEach((t) => store.append(ev(hooks.prompt, t)));
    const spans = [
      { from: 0, to: 1_500 },
      { from: 1_501, to: 4_000 },
      { from: 6_000, to: 7_000 },
    ];
    const one = (limit: number) => spans.map((sp) => store.range(sp.from, sp.to, limit));
    expect(readSpans(store, spans, 10)).toEqual(one(10));
    expect(readSpans(store, spans, 1)).toEqual(one(1));
    expect(readSpans(store, spans, 1)[1]?.truncated).toBe(true);
    expect(readSpans(store, [], 10)).toEqual([]);
  });

  it('counts tool calls per project in a time range', () => {
    const store = track(make(tmp()));
    store.append(ev(hooks.editStart, 1_000));
    store.append(ev(hooks.editStart, 2_000));
    store.append(ev(hooks.prompt, 2_500));
    store.append(ev({ ...hooks.editStart, cwd: '/home/dev/api' }, 3_000));
    store.append(ev(hooks.editStart, 9_000));
    expect(store.toolCounts(0, 5_000)).toEqual({ shop: 2, api: 1 });
    expect(store.toolCounts(6_000, 7_000)).toEqual({});
  });

  it('counts old worktree events under their repo', () => {
    const store = track(make(tmp()));
    const cwd = '/Users/dev/Documents/claude-room/.claude/worktrees/agent-a21149894f5ad5950';
    const tree = ev({ ...hooks.editStart, cwd }, 1_000);
    store.append({ ...tree, project: 'agent-a21149894f5ad5950' });
    store.append(ev({ ...hooks.editStart, cwd: '/Users/dev/Documents/claude-room' }, 2_000));
    expect(store.toolCounts(0, 5_000)).toEqual({ 'claude-room': 2 });
    expect(store.range(0, 5_000).events.map((e) => e.project)).toEqual([
      'claude-room',
      'claude-room',
    ]);
  });

  it('never keeps code or command detail on disk', () => {
    const dir = tmp();
    const store = track(make(dir));
    const secretCode = 'const launchCodes = 424242;';
    const edit = ev(
      { ...hooks.editStart, tool_input: { ...hooks.editStart.tool_input, new_string: secretCode } },
      1_000,
    );
    expect(edit.detail).not.toBeNull();
    store.append(edit);
    const [back] = store.range(0, 2_000).events;
    expect(back?.detail).toBeNull();
    expect(back?.activity).toEqual(edit.activity);
    store.close();
    open = open.filter((s) => s !== store);
    const files = ['events.jsonl', 'events.db'].map((f) => join(dir, f)).filter(existsSync);
    files.forEach((f) => expect(readFileSync(f).toString('latin1')).not.toContain('launchCodes'));
  });

  it('keeps insertion order for equal timestamps', () => {
    const store = track(make(tmp()));
    const a = ev(hooks.sessionStart, 5);
    const b = ev(hooks.prompt, 5);
    store.append(a);
    store.append(b);
    expect(store.range(0, 10).events).toEqual([a, b]);
  });

  it('caps a range and reports truncation', () => {
    const store = track(make(tmp()));
    for (let i = 0; i < 5; i++) store.append(ev(hooks.prompt, i));
    const r = store.range(0, 10, 3);
    expect(r.events.map((e) => e.at)).toEqual([0, 1, 2]);
    expect(r.truncated).toBe(true);
    expect(store.range(0, 10, 5).truncated).toBe(false);
  });

  it('prunes events older than a cutoff', () => {
    const store = track(make(tmp()));
    [1, 2, 3, 4].forEach((at) => store.append(ev(hooks.prompt, at)));
    expect(store.prune(3)).toBe(2);
    expect(store.range(0, 10).events.map((e) => e.at)).toEqual([3, 4]);
    store.append(ev(hooks.stop, 5));
    expect(store.range(0, 10).events.map((e) => e.at)).toEqual([3, 4, 5]);
  });

  it('persists across reopen', () => {
    const dir = tmp();
    const first = make(dir);
    first.append(ev(hooks.sessionStart, 1));
    first.close();
    const second = track(make(dir));
    expect(second.range(0, 10).events).toHaveLength(1);
  });
});

describe('stored events', () => {
  it('read back with no detail even if one was written by an older build', () => {
    const e = ev(hooks.editStart, 1_000);
    expect(parseStoredEvent(JSON.parse(JSON.stringify(e)))).toEqual(withoutDetail(e));
  });

  it('withoutDetail returns a copy and leaves the original alone', () => {
    const e = ev(hooks.bashStart, 1_000);
    const stripped = withoutDetail(e);
    expect(stripped.detail).toBeNull();
    expect(e.detail).not.toBeNull();
    expect(withoutDetail(stripped)).toBe(stripped);
  });
});

describe('jsonl store', () => {
  it('skips corrupt or invalid lines instead of failing', () => {
    const dir = tmp();
    const file = join(dir, 'events.jsonl');
    const store = track(openJsonlStore(file));
    store.append(ev(hooks.sessionStart, 1));
    appendFileSync(file, 'not json\n{"kind":"evil"}\n');
    store.append(ev(hooks.prompt, 2));
    expect(store.range(0, 10).events.map((e) => e.at)).toEqual([1, 2]);
  });

  it('reads an empty range when the file does not exist yet', () => {
    const store = track(openJsonlStore(join(tmp(), 'nested', 'events.jsonl')));
    expect(store.range(0, 10).events).toEqual([]);
    expect(store.prune(10)).toBe(0);
  });
});

describe('openEventStore', () => {
  it('lives under the room home directory', () => {
    const dir = tmp();
    expect(eventStorePath('sqlite', dir)).toBe(join(dir, 'events.db'));
    expect(eventStorePath('jsonl', dir)).toBe(join(dir, 'events.jsonl'));
  });

  it('prefers sqlite when available and prunes on open', () => {
    const dir = tmp();
    const now = 100 * 86_400_000;
    const old = openEventStore({ dir, now: () => now - RETENTION_MS - 10 });
    old.append(ev(hooks.sessionStart, now - RETENTION_MS - 5));
    old.append(ev(hooks.prompt, now - 1_000));
    old.close();
    const store = track(openEventStore({ dir, now: () => now }));
    expect(store.kind).toBe(sqlite ? 'sqlite' : 'jsonl');
    expect(store.range(0, now).events.map((e) => e.kind)).toEqual(['prompt']);
  });

  it('falls back to JSONL when sqlite is unavailable', () => {
    const dir = tmp();
    const store = track(openEventStore({ dir, sqlite: null }));
    expect(store.kind).toBe('jsonl');
    store.append(ev(hooks.prompt, Date.now()));
    expect(existsSync(join(dir, 'events.jsonl'))).toBe(true);
    expect(readFileSync(join(dir, 'events.jsonl'), 'utf8')).toContain('"prompt"');
  });

  it('honors CLAUDE_ROOM_HOME by default', () => {
    const dir = tmp();
    const prev = process.env.CLAUDE_ROOM_HOME;
    process.env.CLAUDE_ROOM_HOME = dir;
    try {
      const store = track(openEventStore({ sqlite: null }));
      store.append(ev(hooks.prompt, Date.now()));
      expect(existsSync(join(dir, 'events.jsonl'))).toBe(true);
    } finally {
      if (prev === undefined) delete process.env.CLAUDE_ROOM_HOME;
      else process.env.CLAUDE_ROOM_HOME = prev;
    }
  });
});
