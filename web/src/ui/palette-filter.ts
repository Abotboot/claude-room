/**
 * The command palette's fuzzy filter: which commands match what was typed, best first.
 * Pure, so it is unit tested.
 */

/** What the filter needs of a command. */
export interface Rankable {
  readonly label: string;
  readonly group: string;
  readonly keywords: readonly string[];
}

const WORD_START = 6;
const RUN = 4;
const MATCH = 1;
const SUBSTRING = 10;
const PREFIX = 8;
/** Matches in the group or keywords count for less than matches in the label. */
const SIDE_WEIGHT = 0.6;

const isWordChar = (c: string): boolean => /[\p{L}\p{N}]/u.test(c);

const atWordStart = (text: string, i: number): boolean =>
  i === 0 || !isWordChar(text.charAt(i - 1));

/** The first place `q` appears at the start of a word in `t`, or 0. */
function wordStartOf(t: string, q: string): number {
  for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + 1)) if (atWordStart(t, i)) return i;
  return 0;
}

/** Lower case, with runs of spaces cut to one and the ends trimmed. */
export const normalize = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * How well `query` matches `text`: every character of the query (spaces ignored) must appear
 * in the text in order. Higher is better; null when it does not match. An empty query
 * matches everything with 0.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = normalize(query).replace(/ /g, '');
  if (q === '') return 0;
  const t = normalize(text);
  let score = 0;
  // Where the whole query sits at the start of a word, the letters are counted from there.
  let from = wordStartOf(t, q);
  let prev = -2;
  for (const c of q) {
    const i = t.indexOf(c, from);
    if (i < 0) return null;
    score += MATCH + (i === prev + 1 ? RUN : 0) + (atWordStart(t, i) ? WORD_START : 0);
    prev = i;
    from = i + 1;
  }
  const whole = normalize(query);
  if (t.startsWith(whole)) score += PREFIX + SUBSTRING;
  else if (t.includes(whole)) score += SUBSTRING;
  // Shorter texts win ties: "Night" over "Night shift lighting".
  return score - t.length * 0.01;
}

/** The best score of a command: its label, or (for less) its group and keywords. */
export function commandScore(query: string, c: Rankable): number | null {
  const label = fuzzyScore(query, c.label);
  const side = fuzzyScore(query, [c.group, ...c.keywords, c.label].join(' '));
  const sideScore = side === null ? null : side * SIDE_WEIGHT;
  if (label === null) return sideScore;
  return sideScore === null ? label : Math.max(label, sideScore);
}

/**
 * The commands that match `query`, best first; equal scores keep their order. An empty query
 * keeps every command in its order.
 */
export function rankCommands<T extends Rankable>(commands: readonly T[], query: string): T[] {
  if (normalize(query) === '') return [...commands];
  return commands
    .map((c, i) => ({ c, i, s: commandScore(query, c) }))
    .filter((r): r is { c: T; i: number; s: number } => r.s !== null)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((r) => r.c);
}

/** The option to highlight after an arrow key: wraps at both ends; -1 when there is none. */
export function moveActive(active: number, count: number, step: number): number {
  if (count <= 0) return -1;
  if (active < 0) return step < 0 ? count - 1 : 0;
  return (((active + step) % count) + count) % count;
}
