/**
 * Games add-on, daily puzzle: what one puzzle is. Puzzles are hand-written and built in (see
 * puzzles-shell-bug.ts and puzzles-regex-git.ts); nothing comes from the network or a model.
 */

/** The four kinds, in the order the days rotate through them. */
export const PUZZLE_KINDS = ['shell', 'bug', 'regex', 'git'] as const;
export type PuzzleKind = (typeof PUZZLE_KINDS)[number];

export interface Puzzle {
  /** Stable and unique: "shell-3". */
  readonly id: string;
  readonly kind: PuzzleKind;
  readonly question: string;
  /** The snippet, one entry per line (empty for a git puzzle told in words). */
  readonly code: readonly string[];
  /** Three or four choices. */
  readonly options: readonly string[];
  /** Index of the right choice in `options`. */
  readonly answer: number;
  /** Why the right choice is right, in a sentence or two. */
  readonly why: string;
}

/** Plain names for each kind, for the card. */
export const KIND_NAMES: Readonly<Record<PuzzleKind, string>> = {
  shell: 'Shell output',
  bug: 'Spot the bug',
  regex: 'Regex match',
  git: 'Git puzzle',
};
