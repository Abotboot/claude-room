import { describe, expect, it } from 'vitest';
import {
  ALL_PUZZLES,
  interleave,
  NO_REPEAT_DAYS,
  PUZZLE_ORDER,
  puzzleForDay,
} from '../src/shared/daily-puzzle';
import { localDayNumber } from '../src/shared/levels';
import { KIND_NAMES, PUZZLE_KINDS, type Puzzle } from '../src/shared/puzzle-types';

const toRegExp = (text: string): RegExp => {
  const m = /^\/(.+)\/([a-z]*)$/.exec(text);
  if (!m) throw new Error(`not a regex: ${text}`);
  return new RegExp(m[1] ?? '', m[2]);
};

describe('the built-in puzzles', () => {
  it('has 30 or more, with unique ids and every kind', () => {
    expect(ALL_PUZZLES.length).toBeGreaterThanOrEqual(30);
    expect(new Set(ALL_PUZZLES.map((p) => p.id)).size).toBe(ALL_PUZZLES.length);
    for (const k of PUZZLE_KINDS) {
      expect(ALL_PUZZLES.filter((p) => p.kind === k).length).toBeGreaterThanOrEqual(6);
      expect(KIND_NAMES[k]).toBeTruthy();
    }
  });

  it('gives each one 3 or 4 different options, a valid answer and a reason', () => {
    for (const p of ALL_PUZZLES) {
      expect(p.options.length, p.id).toBeGreaterThanOrEqual(3);
      expect(p.options.length, p.id).toBeLessThanOrEqual(4);
      expect(new Set(p.options).size, p.id).toBe(p.options.length);
      expect(Number.isInteger(p.answer) && p.answer >= 0, p.id).toBe(true);
      expect(p.answer, p.id).toBeLessThan(p.options.length);
      expect(p.why.length, p.id).toBeGreaterThan(10);
      expect(p.question.length, p.id).toBeGreaterThan(5);
    }
  });

  it('keeps spot-the-bug snippets at five lines and shell ones short', () => {
    for (const p of ALL_PUZZLES.filter((x) => x.kind === 'bug'))
      expect(p.code, p.id).toHaveLength(5);
    for (const p of ALL_PUZZLES.filter((x) => x.kind === 'shell'))
      expect(p.code.length, p.id).toBeLessThanOrEqual(3);
  });

  it('has regex answers that are true for the real pattern', () => {
    for (const p of ALL_PUZZLES.filter((x) => x.kind === 'regex')) {
      const re = toRegExp(p.code[0] ?? '');
      const not = /NOT/.test(p.question);
      const picked = p.options.filter((o) => re.test(o) !== not);
      expect(picked, p.id).toEqual([p.options[p.answer]]);
    }
  });
});

describe('picking the puzzle of the day', () => {
  it('gives the same puzzle for the same day, every time', () => {
    const day = localDayNumber(Date.UTC(2026, 10, 30, 12));
    expect(puzzleForDay(day)).toBe(puzzleForDay(day));
    expect(puzzleForDay(day).id).toBe(PUZZLE_ORDER[day % PUZZLE_ORDER.length]?.id);
  });

  it('never repeats a puzzle within 30 days, wherever the window starts', () => {
    expect(NO_REPEAT_DAYS).toBe(30);
    for (let start = -40; start < 800; start++) {
      const ids = Array.from({ length: NO_REPEAT_DAYS }, (_, i) => puzzleForDay(start + i).id);
      expect(new Set(ids).size).toBe(NO_REPEAT_DAYS);
    }
  });

  it('uses every puzzle once before any comes back', () => {
    const ids = PUZZLE_ORDER.map((_, i) => puzzleForDay(20_000 + i).id);
    expect(new Set(ids).size).toBe(ALL_PUZZLES.length);
  });

  it('takes the kinds in turn, day by day', () => {
    for (let day = 0; day < 64; day++)
      expect(puzzleForDay(day).kind).not.toBe(puzzleForDay(day + 1).kind);
    expect(PUZZLE_ORDER.slice(0, 4).map((p) => p.kind)).toEqual([...PUZZLE_KINDS]);
  });

  it('interleaves lists of different lengths without losing any', () => {
    const p = (id: string, kind: Puzzle['kind']): Puzzle => ({
      id,
      kind,
      question: 'q?',
      code: [],
      options: ['a', 'b', 'c'],
      answer: 0,
      why: 'because',
    });
    const out = interleave([p('s1', 'shell'), p('s2', 'shell'), p('g1', 'git')]);
    expect(out.map((x) => x.id)).toEqual(['s1', 'g1', 's2']);
    expect(interleave([])).toEqual([]);
    expect(() => puzzleForDay(1, [])).toThrow();
  });
});
