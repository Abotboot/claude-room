import { describe, expect, it } from 'vitest';
import { emptyLedger, type CoinLedger } from '../src/shared/coin-ledger';
import { COIN_RULES } from '../src/shared/coin-rules';
import { parseLedger } from '../src/shared/coin-shop';
import { puzzleForDay } from '../src/shared/daily-puzzle';
import { localDayNumber } from '../src/shared/levels';
import { answerPuzzle, puzzleView } from '../src/shared/puzzle-coins';
import { parsePuzzleView, PuzzleBodySchema } from '../src/shared/puzzle-view';

const at = new Date(2026, 10, 30, 10, 0).getTime();
const day = localDayNumber(at);
const right = puzzleForDay(day).answer;
const wrong = (right + 1) % puzzleForDay(day).options.length;

function answered(l: CoinLedger, d: number, choice: number, when: number): CoinLedger {
  const r = answerPuzzle(l, d, choice, when);
  if (!r.ok) throw new Error(r.error);
  return r.ledger;
}

describe('the daily puzzle coin rule', () => {
  it('pays the puzzle coins for a right first answer of the day', () => {
    const r = answerPuzzle(emptyLedger(), day, right, at);
    expect(r).toMatchObject({ ok: true, coins: COIN_RULES.puzzle.coins });
    if (!r.ok) return;
    expect(r.ledger.earned).toBe(COIN_RULES.puzzle.coins);
    expect(r.ledger.today.puzzle).toBe(COIN_RULES.puzzle.coins);
    expect(r.ledger.recent.at(-1)).toMatchObject({ source: 'puzzle' });
    expect(puzzleView(r.ledger, at)).toEqual({ day, choice: right, correct: true });
  });

  it('pays nothing for a wrong answer, and that is the one try of the day', () => {
    const r = answerPuzzle(emptyLedger(), day, wrong, at);
    expect(r).toMatchObject({ ok: true, coins: 0 });
    if (!r.ok) return;
    expect(r.ledger.puzzle).toEqual({ day, choice: wrong, correct: false });
    expect(answerPuzzle(r.ledger, day, right, at + 1000)).toEqual({
      ok: false,
      error: 'answered',
    });
  });

  it('pays once a day only, and again the next day', () => {
    const first = answered(emptyLedger(), day, right, at);
    expect(answerPuzzle(first, day, right, at + 60_000)).toEqual({ ok: false, error: 'answered' });
    const tomorrowAt = new Date(2026, 11, 1, 9, 0).getTime();
    const tomorrow = localDayNumber(tomorrowAt);
    expect(puzzleView(first, tomorrowAt)).toEqual({ day: tomorrow, choice: null, correct: null });
    const next = answered(first, tomorrow, puzzleForDay(tomorrow).answer, tomorrowAt);
    expect(next.earned).toBe(2 * COIN_RULES.puzzle.coins);
  });

  it('refuses a day other than today and a choice that is not there', () => {
    expect(answerPuzzle(emptyLedger(), day - 1, right, at)).toEqual({ ok: false, error: 'stale' });
    expect(answerPuzzle(emptyLedger(), day + 1, right, at)).toEqual({ ok: false, error: 'stale' });
    expect(answerPuzzle(emptyLedger(), day, 7, at)).toEqual({ ok: false, error: 'choice' });
    expect(answerPuzzle(emptyLedger(), day, -1, at)).toEqual({ ok: false, error: 'choice' });
  });

  it('never pays more than the daily cap, even with a hand-made count', () => {
    const full = { ...emptyLedger(), day, today: { ...emptyLedger().today, puzzle: 5 } };
    const r = answerPuzzle(full, day, right, at);
    expect(r).toMatchObject({ ok: true, coins: 0 });
  });

  it('keeps the answer in the saved ledger and reads one from before the puzzle', () => {
    const l = answered(emptyLedger(), day, right, at);
    expect(parseLedger(JSON.parse(JSON.stringify(l)))).toEqual(l);
    const { puzzle: _p, ...old } = emptyLedger();
    const { puzzle: _c, ...oldToday } = old.today;
    const parsed = parseLedger({ ...old, today: oldToday });
    expect(parsed?.puzzle).toBeNull();
    expect(parsed?.today.puzzle).toBe(0);
  });

  it('checks what goes over the wire', () => {
    expect(PuzzleBodySchema.safeParse({ day, choice: 1 }).success).toBe(true);
    expect(PuzzleBodySchema.safeParse({ day, choice: 1, coins: 9 }).success).toBe(false);
    expect(PuzzleBodySchema.safeParse({ day: 'x', choice: 1 }).success).toBe(false);
    expect(parsePuzzleView({ day, choice: null, correct: null })).toEqual({
      day,
      choice: null,
      correct: null,
    });
    expect(parsePuzzleView({ day, choice: 'a', correct: true })).toBeNull();
  });
});
