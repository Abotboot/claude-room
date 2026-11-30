/**
 * The daily puzzle card: the question, the snippet, the choices, and once answered which one
 * was right, why, and the streak. Plain data for ItemCard (text only). Pure.
 */
import { KIND_NAMES, type Puzzle } from '../../../../src/shared/puzzle-types';
import {
  card,
  plural,
  type CardRow,
  type CardSection,
  type ItemCardModel,
} from '../../ui/item-card';

export const PUZZLE_TITLE = "Today's puzzle";

export interface PuzzleState {
  readonly puzzle: Puzzle;
  /** The answer given today, or null before it. */
  readonly choice: number | null;
  /** Streak now and the best, in this browser (null in the demo). */
  readonly streak: { readonly count: number; readonly best: number } | null;
  /** Coins the answer paid, when this page just gave it (null otherwise). */
  readonly coins: number | null;
  /** The demo: answers count for nothing. */
  readonly demo: boolean;
}

/** What a refused answer says. */
export const PUZZLE_ERRORS: Readonly<Record<string, string>> = {
  answered: 'Today is already answered. A new puzzle comes tomorrow.',
  stale: 'A new day has started, so here is a new puzzle.',
  busy: 'Too many clicks. Wait a moment and try again.',
  offline: 'Could not reach the office. Try again.',
};

const letter = (i: number): string => String.fromCharCode(65 + i);

function optionRow(s: PuzzleState, i: number): CardRow {
  const text = `${letter(i)}. ${s.puzzle.options[i] ?? ''}`;
  if (s.choice === null) return { text, action: `pick:${i}` };
  if (i === s.puzzle.answer) return { text, note: i === s.choice ? 'Your answer, right' : 'Right' };
  return i === s.choice ? { text, note: 'Your answer' } : { text };
}

function resultText(s: PuzzleState): string {
  const right = s.choice === s.puzzle.answer;
  if (!right) return 'Not this time. One try a day, so come back tomorrow.';
  if (s.demo) return 'Right! The demo pays no coins.';
  return s.coins ? `Right! +${plural(s.coins, 'coin')}.` : 'Right!';
}

function streakRow(s: PuzzleState): CardRow | null {
  if (!s.streak) return null;
  const { count, best } = s.streak;
  return { text: `Streak: ${plural(count, 'day')} in a row`, note: `Best ${best}` };
}

function answeredSections(s: PuzzleState): CardSection[] {
  const streak = streakRow(s);
  return [
    { heading: 'Result', rows: [{ text: resultText(s) }, ...(streak ? [streak] : [])] },
    { heading: 'Why', rows: [{ text: s.puzzle.why }] },
  ];
}

export function puzzleCard(s: PuzzleState): ItemCardModel {
  const { puzzle } = s;
  const code: CardSection[] =
    puzzle.code.length > 0
      ? [
          {
            heading: 'The code',
            code: true,
            rows: puzzle.code.map((line) => ({ text: line || '\u00a0' })),
          },
        ]
      : [];
  const heading = s.choice === null ? 'Pick one' : 'The choices';
  return card(PUZZLE_TITLE, {
    lead: `${KIND_NAMES[puzzle.kind]}: ${puzzle.question}`,
    sections: [
      ...code,
      { heading, rows: puzzle.options.map((_, i) => optionRow(s, i)) },
      ...(s.choice === null ? [] : answeredSections(s)),
    ],
  });
}

/** The words for the note in the office (screen readers and the items list). */
export const NOTE_NAME = "Today's puzzle";
