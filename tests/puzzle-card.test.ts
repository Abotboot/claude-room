import { afterEach, describe, expect, it, vi } from 'vitest';
import { puzzleForDay } from '../src/shared/daily-puzzle';
import { fetchPuzzle, postPuzzle } from '../web/src/games/puzzle/puzzle-api';
import { puzzleCard, PUZZLE_ERRORS, PUZZLE_TITLE } from '../web/src/games/puzzle/puzzle-card';
import {
  currentStreak,
  emptyStreak,
  loadStreak,
  parseStreak,
  recordAnswer,
  saveStreak,
  STREAK_KEY,
} from '../web/src/games/puzzle/streak';

afterEach(() => vi.unstubAllGlobals());

describe('the puzzle streak', () => {
  it('grows on right answers on days in a row and keeps the best', () => {
    let s = recordAnswer(emptyStreak(), 10, true);
    s = recordAnswer(s, 11, true);
    s = recordAnswer(s, 12, true);
    expect(s).toEqual({ count: 3, best: 3, last: 12 });
    s = recordAnswer(s, 13, false);
    expect(s).toEqual({ count: 0, best: 3, last: 13 });
    s = recordAnswer(s, 15, true);
    expect(s).toEqual({ count: 1, best: 3, last: 15 });
  });

  it('counts a day once, and ends when a day is missed', () => {
    const s = recordAnswer(emptyStreak(), 10, true);
    expect(recordAnswer(s, 10, false)).toBe(s);
    expect(recordAnswer(s, 9, true)).toBe(s);
    expect(currentStreak(s, 10)).toBe(1);
    expect(currentStreak(s, 11)).toBe(1);
    expect(currentStreak(s, 12)).toBe(0);
  });

  it('reads only a well-formed saved streak', () => {
    expect(parseStreak(null)).toEqual(emptyStreak());
    expect(parseStreak('{')).toEqual(emptyStreak());
    expect(parseStreak('{"count":-1,"best":0,"last":3}')).toEqual(emptyStreak());
    expect(parseStreak('{"count":4,"best":2,"last":3}')).toEqual({ count: 4, best: 4, last: 3 });
  });

  it('survives storage that is missing or throws', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    saveStreak({ count: 2, best: 5, last: 9 });
    expect(store.has(STREAK_KEY)).toBe(true);
    expect(loadStreak()).toEqual({ count: 2, best: 5, last: 9 });
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    expect(loadStreak()).toEqual(emptyStreak());
    expect(() => saveStreak(emptyStreak())).not.toThrow();
  });
});

const bug = puzzleForDay(1);
const base = { puzzle: bug, choice: null, streak: { count: 2, best: 4 }, coins: null, demo: false };

describe('the puzzle card', () => {
  it('asks the question with the code and one button per choice', () => {
    const c = puzzleCard(base);
    expect(c.title).toBe(PUZZLE_TITLE);
    expect(c.lead).toContain(bug.question);
    const [code, choices] = c.sections;
    expect(code?.code).toBe(true);
    expect(code?.rows.map((r) => r.text)).toEqual(bug.code.map((l) => l || '\u00a0'));
    expect(choices?.rows.map((r) => r.action)).toEqual(bug.options.map((_, i) => `pick:${i}`));
    expect(choices?.rows[0]?.text).toMatch(/^A\. /);
  });

  it('shows the right one, why, the coins and the streak once answered', () => {
    const c = puzzleCard({ ...base, choice: bug.answer, coins: 5 });
    const text = JSON.stringify(c);
    expect(text).toContain('Right! +5 coins.');
    expect(text).toContain(bug.why);
    expect(text).toContain('Streak: 2 days in a row');
    expect(c.sections.flatMap((s) => s.rows).some((r) => r.action)).toBe(false);
  });

  it('marks a wrong answer and the right one, with no git code box', () => {
    const git = puzzleForDay(3);
    expect(git.kind).toBe('git');
    const wrong = (git.answer + 1) % git.options.length;
    const c = puzzleCard({ ...base, puzzle: git, choice: wrong });
    const rows = c.sections[0]?.rows ?? [];
    expect(rows[wrong]?.note).toBe('Your answer');
    expect(rows[git.answer]?.note).toBe('Right');
    expect(JSON.stringify(c)).toContain('Not this time');
  });

  it('says the demo pays nothing and has no streak', () => {
    const c = puzzleCard({ ...base, choice: bug.answer, demo: true, streak: null });
    expect(JSON.stringify(c)).toContain('The demo pays no coins');
    expect(JSON.stringify(c)).not.toContain('Streak');
    expect(puzzleCard({ ...base, choice: bug.answer }).sections[2]?.rows[0]?.text).toBe('Right!');
  });

  it('has plain words for every refusal', () => {
    for (const k of ['answered', 'stale', 'busy', 'offline']) expect(PUZZLE_ERRORS[k]).toBeTruthy();
  });
});

const reply = (status: number, body: unknown) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('talking to the office', () => {
  it('reads today and refuses junk', async () => {
    expect(await fetchPuzzle(reply(200, { day: 5, choice: 1, correct: false }))).toEqual({
      day: 5,
      choice: 1,
      correct: false,
    });
    expect(await fetchPuzzle(reply(404, {}))).toBeNull();
    expect(await fetchPuzzle(reply(200, { day: 'x' }))).toBeNull();
    const broken = (async () => {
      throw new Error('down');
    }) as unknown as typeof fetch;
    expect(await fetchPuzzle(broken)).toBeNull();
    expect((await postPuzzle(1, 0, broken)).error).toBe('offline');
  });

  it('sends an answer and reads the coins, or the reason it was refused', async () => {
    const ok = await postPuzzle(
      5,
      1,
      reply(200, { puzzle: { day: 5, choice: 1, correct: true }, coins: 5, view: null }),
    );
    expect(ok).toMatchObject({ coins: 5, error: null, puzzle: { correct: true } });
    const again = await postPuzzle(
      5,
      1,
      reply(409, { error: 'answered', puzzle: { day: 5, choice: 0, correct: false } }),
    );
    expect(again).toMatchObject({ coins: null, error: 'answered', puzzle: { choice: 0 } });
    expect((await postPuzzle(5, 1, reply(429, {}))).error).toBe('busy');
    expect((await postPuzzle(5, 1, reply(500, {}))).error).toBe('offline');
  });
});
