import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import {
  ACHIEVEMENTS,
  advanceProgress,
  emptyProgress,
  isUnlocked,
  newlyEarned,
  parseProgress,
} from '../src/shared/achievements';
import { hooks } from './fixtures/hooks';

const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).getTime();
const ev = (payload: unknown, t: number): RoomEvent => {
  const e = toRoomEvent(payload, t);
  if (!e) throw new Error('bad fixture');
  return e;
};
const bashEnd = (command: string, t: number) =>
  ev({ ...hooks.bashStart, hook_event_name: 'PostToolUse', tool_input: { command } }, t);
const bashFail = (command: string, t: number) =>
  ev({ ...hooks.bashStart, hook_event_name: 'PostToolUseFailure', tool_input: { command } }, t);
const tool = (t: number) => ev(hooks.editStart, t);

describe('advanceProgress', () => {
  it('counts lifetime totals and only takes events after the last check', () => {
    const batch = [
      tool(at(2, 10)),
      bashEnd('npm test', at(2, 11)),
      bashEnd('git commit -m x', at(2, 12)),
    ];
    const p = advanceProgress(emptyProgress(), batch);
    expect(p.totals).toMatchObject({ tools: 1, testsPassed: 1, commits: 1 });
    expect(p.until).toBe(at(2, 12));
    expect(advanceProgress(p, batch)).toEqual(p); // same events again: nothing double counted
  });

  it('keeps per-day numbers across checks on the same day and starts fresh the next day', () => {
    let p = advanceProgress(emptyProgress(), [bashEnd('npm test', at(3, 9))]);
    p = advanceProgress(p, [bashEnd('npm test', at(3, 15))]);
    expect(p.today.testsPassed).toBe(2);
    p = advanceProgress(p, [tool(at(4, 9))]);
    expect(p.today).toMatchObject({ tools: 1, testsPassed: 0 });
  });
});

describe('achievements', () => {
  const earned = (events: RoomEvent[]) =>
    newlyEarned(emptyProgress(), advanceProgress(emptyProgress(), events)).map((a) => a.id);

  it('earns night owl and early bird from the hour of real work', () => {
    expect(earned([tool(at(5, 2))])).toContain('night-owl');
    expect(earned([tool(at(5, 6))])).toContain('early-bird');
    expect(earned([tool(at(5, 14))])).not.toContain('night-owl');
  });

  it('earns a green day only with enough passing runs and no failures that day', () => {
    const pass = Array.from({ length: 5 }, (_, i) => bashEnd('npm test', at(6, 10 + i)));
    expect(earned(pass)).toContain('green-day');
    expect(earned([...pass, bashFail('npm test', at(6, 18))])).not.toContain('green-day');
  });

  it('counts commits toward Ship it', () => {
    const commits = Array.from({ length: 50 }, (_, i) => bashEnd('git commit -m x', at(7, 9) + i));
    expect(earned(commits)).toContain('ship-it');
    expect(earned(commits.slice(1))).not.toContain('ship-it');
  });

  it('reports an achievement only once', () => {
    const p1 = advanceProgress(emptyProgress(), [tool(at(8, 2))]);
    const p2 = advanceProgress(
      { ...p1, earned: newlyEarned(emptyProgress(), p1).map((a) => a.id) },
      [tool(at(8, 3))],
    );
    expect(newlyEarned(p1, p2).map((a) => a.id)).not.toContain('night-owl');
  });

  it('unlocks office items; free items are always available', () => {
    expect(isUnlocked('rug', 'plum', [])).toBe(true);
    expect(isUnlocked('desk', 'mug', [])).toBe(true);
    expect(isUnlocked('rug', 'navy', [])).toBe(false);
    expect(isUnlocked('rug', 'navy', ['night-owl'])).toBe(true);
    expect(isUnlocked('plant', 'cactus', ['ship-it'])).toBe(true);
    expect(ACHIEVEMENTS.length).toBe(10);
  });
});

describe('parseProgress', () => {
  it('survives junk in storage', () => {
    expect(parseProgress('nope')).toEqual(emptyProgress());
    expect(parseProgress(null)).toEqual(emptyProgress());
    const p = advanceProgress(emptyProgress(), [tool(at(9, 10))]);
    expect(parseProgress(JSON.stringify(p))).toEqual(p);
  });
});
