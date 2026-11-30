import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  emptyBook,
  hasSpend,
  MAX_BOOK_AGENTS,
  parseBook,
  pruneBook,
  recordSpend,
  spendOn,
} from '../src/shared/cost-book';
import { agentCosts, BOOK_SAVE_MS, createCostRecorder } from '../src/server/cost-book-file';
import { createRoom, reduce, applyMeta } from '../src/shared/reducer';
import { toRoomEvent } from '../src/shared/events';
import type { RoomState } from '../src/shared/state';

const D1 = '2026-11-20';
const D2 = '2026-11-21';
const c = (id: string, project: string, usd: number) => ({ id, project, usd });

describe('cost book', () => {
  it('adds only what each agent spent since last seen, per day and project', () => {
    let b = recordSpend(emptyBook(), D1, [c('a', 'shop', 1), c('b', 'blog', 0.5)]);
    b = recordSpend(b, D1, [c('a', 'shop', 1.5)]);
    b = recordSpend(b, D2, [c('a', 'shop', 2), c('b', 'blog', 0.5)]);
    expect(b.days[D1]).toEqual({ shop: 1.5, blog: 0.5 });
    expect(b.days[D2]).toEqual({ shop: 0.5 });
    expect(spendOn(b, [D1, D2])).toEqual({ shop: 2, blog: 0.5 });
    expect(hasSpend(b, [D2])).toBe(true);
    expect(hasSpend(b, ['2020-01-01'])).toBe(false);
  });

  it('treats a total that went down as a fresh session', () => {
    let b = recordSpend(emptyBook(), D1, [c('a', 'shop', 3)]);
    b = recordSpend(b, D1, [c('a', 'shop', 1)]);
    expect(b.days[D1]).toEqual({ shop: 4 });
  });

  it('returns the same book when nothing changed, and ignores bad numbers', () => {
    const b = recordSpend(emptyBook(), D1, [c('a', 'shop', 1)]);
    expect(recordSpend(b, D1, [c('a', 'shop', 1)])).toBe(b);
    expect(recordSpend(b, D1, [c('x', 'shop', Number.NaN), c('y', 'p', -1), c('z', '', 2)])).toBe(
      b,
    );
  });

  it('remembers a bounded number of agents', () => {
    const many = Array.from({ length: MAX_BOOK_AGENTS + 5 }, (_, i) => c(`a${i}`, 'shop', 0.01));
    const b = recordSpend(emptyBook(), D1, many);
    expect(Object.keys(b.agents)).toHaveLength(MAX_BOOK_AGENTS);
  });

  it('prunes old days and agents', () => {
    let b = recordSpend(emptyBook(), D1, [c('a', 'shop', 1)]);
    b = recordSpend(b, D2, [c('b', 'shop', 1)]);
    const p = pruneBook(b, D2);
    expect(Object.keys(p.days)).toEqual([D2]);
    expect(Object.keys(p.agents)).toEqual(['b']);
  });

  it('parses only a valid book', () => {
    const b = recordSpend(emptyBook(), D1, [c('a', 'shop', 1)]);
    expect(parseBook(JSON.parse(JSON.stringify(b)))).toEqual(b);
    expect(parseBook({ agents: {}, days: { nope: {} } })).toEqual(emptyBook());
    expect(parseBook('junk')).toEqual(emptyBook());
  });
});

function pricedState(): RoomState {
  const start = toRoomEvent(
    { session_id: 's1', cwd: '/home/dev/shop', hook_event_name: 'SessionStart' },
    1,
  );
  if (!start) throw new Error('bad fixture');
  return applyMeta(reduce(createRoom(), start), 's1', {
    model: 'claude-sonnet-4-5',
    usage: { input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0, contextTokens: 0 },
    todos: null,
  });
}

describe('cost recorder', () => {
  it('prices each agent from its usage and model', () => {
    const costs = agentCosts(pricedState());
    expect(costs).toHaveLength(1);
    expect(costs[0]?.project).toBe('shop');
    expect(costs[0]?.usd).toBeGreaterThan(0);
    expect(agentCosts(createRoom())).toEqual([]);
  });

  it('saves a private file now and then, and on flush, and loads it back', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cr-book-')), 'costs.json');
    let clock = new Date(2026, 10, 25, 12).getTime();
    const rec = createCostRecorder({ file, now: () => clock });
    rec.record(pricedState());
    // The first change saves at once (nothing saved yet).
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(rec.book());
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600);
    rec.tick();
    const again = createCostRecorder({ file, now: () => clock });
    expect(again.book()).toEqual(rec.book());
    clock += BOOK_SAVE_MS;
    again.flush();
  });

  it('starts fresh from a broken file and keeps working without one', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cr-book-')), 'costs.json');
    writeFileSync(file, '{oops');
    const rec = createCostRecorder({ file, now: () => 0 });
    expect(rec.book()).toEqual(emptyBook());
    const mem = createCostRecorder({ file: null, now: () => 0 });
    mem.record(pricedState());
    mem.flush();
    expect(Object.keys(mem.book().agents)).toHaveLength(1);
  });

  it('warns once when it cannot save', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cr-book-'));
    // A folder where the file should be: every save fails.
    const warn = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    let clock = 0;
    const rec = createCostRecorder({ file: dir, now: () => clock });
    expect(() => rec.record(pricedState())).not.toThrow();
    clock += BOOK_SAVE_MS;
    rec.flush();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
