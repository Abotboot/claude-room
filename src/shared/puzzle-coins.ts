/**
 * Games add-on, daily puzzle on the server: one try a day, checked against the day's own
 * puzzle, and coins only when that one answer is right. Every change returns a new ledger.
 * Pure.
 */
import { earn, type CoinLedger } from './coin-ledger';
import { puzzleForDay } from './daily-puzzle';
import { localDayNumber } from './levels';
import type { PuzzleView } from './puzzle-view';

export type PuzzleError = 'stale' | 'answered' | 'choice';

export type PuzzleResult =
  | { readonly ok: true; readonly ledger: CoinLedger; readonly coins: number }
  | { readonly ok: false; readonly error: PuzzleError };

export function puzzleView(l: CoinLedger, at: number): PuzzleView {
  const day = localDayNumber(at);
  const a = l.puzzle?.day === day ? l.puzzle : null;
  return { day, choice: a?.choice ?? null, correct: a?.correct ?? null };
}

/**
 * Answers the day's puzzle. `day` is the day the page showed: a page left open past midnight
 * gets 'stale' and shows the new puzzle instead. A second answer the same day is refused.
 */
export function answerPuzzle(l: CoinLedger, day: number, choice: number, at: number): PuzzleResult {
  if (day !== localDayNumber(at)) return { ok: false, error: 'stale' };
  if (l.puzzle?.day === day) return { ok: false, error: 'answered' };
  const puzzle = puzzleForDay(day);
  if (choice < 0 || choice >= puzzle.options.length) return { ok: false, error: 'choice' };
  const correct = choice === puzzle.answer;
  const marked: CoinLedger = { ...l, puzzle: { day, choice, correct } };
  const ledger = correct ? earn(marked, 'puzzle', at) : marked;
  return { ok: true, ledger, coins: ledger.earned - l.earned };
}
