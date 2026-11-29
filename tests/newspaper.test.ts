import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { lastWeek, newspaper } from '../src/shared/newspaper';
import { hooks, withSession } from './fixtures/hooks';

const t = (d: number, h = 10) => new Date(2026, 10, d, h).getTime(); // November 2026
const ev = (payload: unknown, at: number): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};
/** A command as Claude Code reports it: a start, then a successful end. */
const done = (command: string, at: number, session = 'sess-1') => [
  ev(withSession({ ...hooks.bashStart, tool_input: { command } }, session), at),
  ev(
    withSession(
      { ...hooks.bashStart, hook_event_name: 'PostToolUse', tool_input: { command } },
      session,
    ),
    at + 1,
  ),
];

describe('lastWeek', () => {
  it('is the Monday-to-Monday week before the current one', () => {
    // Sunday 29 Nov 2026 → the week of Mon 16 Nov … Mon 23 Nov? no: the last full week before
    // the current week (which started Mon 23 Nov) is Mon 16 – Mon 23.
    const w = lastWeek(t(29));
    expect(new Date(w.from).getDate()).toBe(16);
    expect(new Date(w.to).getDate()).toBe(23);
    expect(w.edition).toBe('2026-11-16');
    // On Monday 30 Nov the new edition covers 23–30 Nov.
    expect(lastWeek(t(30)).edition).toBe('2026-11-23');
  });
});

describe('newspaper', () => {
  const week = lastWeek(t(30));

  it('a quiet week gets a quiet headline', () => {
    const p = newspaper([], week, 0);
    expect(p.headline).toBe('A quiet week at the office');
    expect(p.title).toBe('The Claude Room Times');
  });

  it('a shipping week leads with the commits and names the employee of the week', () => {
    const events = [
      ev(hooks.sessionStart, t(24, 9)),
      ...Array.from({ length: 12 }, (_, i) => done('git commit -m x', t(24, 10) + i * 1000)).flat(),
      ...Array.from({ length: 3 }, (_, i) => done('npm test', t(25, 11) + i * 1000)).flat(),
    ];
    const p = newspaper(events, week, 14);
    expect(p.headline).toBe('12 commits: a shipping week');
    expect(p.stories.join(' ')).toContain('Employee of the week: shop');
    expect(p.stories.join(' ')).toContain('3 passing test runs');
    expect(p.stories.join(' ')).toContain('The office cat napped for 14 hours');
    expect(p.stories.join(' ')).toMatch(/busiest day was Tuesday/);
  });

  it('privacy mode prints no project name', () => {
    const events = [ev(hooks.sessionStart, t(24, 9)), ...done('git commit -m x', t(24, 10))];
    const text = newspaper(events, week, 0, { hideNames: true }).stories.join(' ');
    expect(text).not.toContain('shop');
    expect(text).toContain('Employee of the week: a busy worker');
  });

  it('a red week says so', () => {
    const fail = (at: number) => ev({ ...hooks.bashFail, tool_input: { command: 'npm test' } }, at);
    const p = newspaper(
      [fail(t(24)), fail(t(24, 11)), fail(t(24, 12)), ...done('npm test', t(24, 13))],
      week,
      0,
    );
    expect(p.headline).toBe('A tough week for the tests');
  });
});
