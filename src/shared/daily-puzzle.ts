/**
 * Games add-on, daily puzzle: which puzzle a local day gets. Deterministic from the day number
 * alone (no network, no model, no randomness): the days walk one fixed list that takes the
 * kinds in turn (shell, bug, regex, git), so a puzzle comes back only after every other one
 * had its day. Pure.
 */
import { PUZZLE_KINDS, type Puzzle } from './puzzle-types';
import { BUG_PUZZLES, SHELL_PUZZLES } from './puzzles-shell-bug';
import { GIT_PUZZLES, REGEX_PUZZLES } from './puzzles-regex-git';

/** Every built-in puzzle. */
export const ALL_PUZZLES: readonly Puzzle[] = [
  ...SHELL_PUZZLES,
  ...BUG_PUZZLES,
  ...REGEX_PUZZLES,
  ...GIT_PUZZLES,
];

/** A puzzle never comes back within this many days. */
export const NO_REPEAT_DAYS = 30;

/** The kinds taken in turn: the first of each kind, then the second of each, and so on. */
export function interleave(puzzles: readonly Puzzle[]): readonly Puzzle[] {
  const lists = PUZZLE_KINDS.map((k) => puzzles.filter((p) => p.kind === k));
  const longest = Math.max(0, ...lists.map((l) => l.length));
  return Array.from({ length: longest }, (_, i) =>
    lists.flatMap((l) => (i < l.length ? [l[i] as Puzzle] : [])),
  ).flat();
}

export const PUZZLE_ORDER: readonly Puzzle[] = interleave(ALL_PUZZLES);

const mod = (n: number, m: number): number => ((n % m) + m) % m;

/** The puzzle of a local day number (see localDayNumber). */
export function puzzleForDay(day: number, order: readonly Puzzle[] = PUZZLE_ORDER): Puzzle {
  const p = order[mod(Math.trunc(day), order.length)];
  if (!p) throw new Error('no puzzles');
  return p;
}
