import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { coversYesterday, morningEdition, morningPaper } from '../src/shared/morning-paper';
import { hooks, withSession } from './fixtures/hooks';

/** Local time in November 2026 (Friday 27th, Monday 30th). */
const at = (day: number, h: number, m = 0) => new Date(2026, 10, day, h, m).getTime();
const ev = (payload: unknown, t: number): RoomEvent => {
  const e = toRoomEvent(payload, t);
  if (!e) throw new Error('bad fixture');
  return e;
};
/** A command as Claude Code reports it: a start, then a successful end. */
const done = (command: string, t: number) => [
  ev(withSession({ ...hooks.bashStart, tool_input: { command } }, 'sess-1'), t),
  ev(
    withSession(
      { ...hooks.bashStart, hook_event_name: 'PostToolUse', tool_input: { command } },
      'sess-1',
    ),
    t + 1,
  ),
];

describe('morningEdition', () => {
  it('covers yesterday after a normal night', () => {
    const e = morningEdition(at(30, 9), at(29, 19));
    expect(e).toEqual({ day: '2026-11-30', from: at(29, 0), to: at(30, 0) });
    expect(coversYesterday(e)).toBe(true);
  });

  it('counts work past midnight as the day before', () => {
    const e = morningEdition(at(30, 9), at(30, 1));
    expect(e.from).toBe(at(29, 0));
    expect(e.to).toBe(at(30, 0));
  });

  it('reaches back to the last working day after a weekend', () => {
    const e = morningEdition(at(30, 9), at(27, 18));
    expect(e.from).toBe(at(27, 0));
    expect(coversYesterday(e)).toBe(false);
  });
});

describe('morningPaper', () => {
  const edition = morningEdition(at(30, 9), at(29, 19));

  it('says so when nothing happened', () => {
    const p = morningPaper([], edition);
    expect(p.title).toBe('The Morning Paper');
    expect(p.dateline).toBe('Yesterday');
    expect(p.stories).toEqual(['Nothing happened.']);
  });

  it('leads with merged pull requests', () => {
    const events = [
      ...done('gh pr merge 12 --squash', at(29, 15)),
      ...done('git commit -m x', at(29, 14)),
    ].sort((a, b) => a.at - b.at);
    const p = morningPaper(events, edition);
    expect(p.headline).toBe('1 pull request merged');
    expect(p.stories).toContain('1 commit and 0 files changed.');
  });

  it('counts commits and tests, and only inside the edition', () => {
    const events = [
      ...done('git commit -m old', at(28, 10)),
      ...[10, 11, 12, 13, 14].flatMap((h) => done(`git commit -m c${h}`, at(29, h))),
      ...done('npm test', at(29, 16)),
    ];
    const p = morningPaper(events, edition);
    expect(p.headline).toBe('5 commits shipped');
    expect(p.stories).toContain('1 passing test run and 0 failing ones.');
  });

  it('prints no names in privacy mode', () => {
    const events = done('npm test', at(29, 16));
    expect(morningPaper(events, edition).headline).toBe('All tests green');
    const hidden = morningPaper(events, edition, true);
    expect(hidden.stories.join(' ')).toContain('a busy worker');
  });

  it('says since which day after a weekend', () => {
    const weekend = morningEdition(at(30, 9), at(27, 18));
    expect(morningPaper([], weekend).dateline).toMatch(/^Since /);
    const mixed = morningPaper(done('ls', at(27, 12)), weekend);
    expect(mixed.headline).toBe('Good morning');
  });
});
