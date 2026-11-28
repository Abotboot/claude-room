export interface TypingOptions {
  /** Base speed; lowered automatically when the text would take longer than maxTotalMs. */
  readonly msPerChar: number;
  /** Pause after each line, like pressing Enter. */
  readonly lineGapMs: number;
  /** The whole snippet finishes typing within this time. */
  readonly maxTotalMs: number;
}

export interface TypingPlan {
  /** When each line starts typing (ms from open). */
  readonly starts: readonly number[];
  readonly msPerChar: number;
  readonly lineGapMs: number;
  readonly totalMs: number;
}

export interface Visible {
  /** Lines before this index are fully shown. */
  readonly line: number;
  /** Characters shown of the current line. */
  readonly chars: number;
  readonly done: boolean;
}

export const DEFAULT_TYPING: TypingOptions = { msPerChar: 14, lineGapMs: 60, maxTotalMs: 2_400 };

/** Plan when each line of a snippet starts typing, so long snippets still finish quickly. */
export function typingSchedule(
  lengths: readonly number[],
  opts: TypingOptions = DEFAULT_TYPING,
): TypingPlan {
  const chars = lengths.reduce((n, l) => n + l, 0);
  const gaps = lengths.length * opts.lineGapMs;
  const lineGapMs =
    gaps > opts.maxTotalMs / 2 ? opts.maxTotalMs / 2 / lengths.length : opts.lineGapMs;
  const budget = opts.maxTotalMs - lengths.length * lineGapMs;
  const msPerChar = chars * opts.msPerChar > budget && chars > 0 ? budget / chars : opts.msPerChar;
  const starts = lengths.reduce<number[]>(
    (acc, _len, i) =>
      i === 0
        ? [0]
        : [...acc, (acc[i - 1] as number) + (lengths[i - 1] as number) * msPerChar + lineGapMs],
    [],
  );
  const last = lengths.length - 1;
  const totalMs = last < 0 ? 0 : (starts[last] as number) + (lengths[last] as number) * msPerChar;
  return { starts, msPerChar, lineGapMs, totalMs };
}

/** Which part of the snippet is on screen `t` ms after opening. */
export function visibleAt(plan: TypingPlan, lengths: readonly number[], t: number): Visible {
  if (t >= plan.totalMs) return { line: lengths.length, chars: 0, done: true };
  let line = 0;
  while (line + 1 < plan.starts.length && (plan.starts[line + 1] as number) <= t) line++;
  const into = t - (plan.starts[line] as number);
  const len = lengths[line] as number;
  const chars = Math.floor(into / plan.msPerChar);
  if (chars >= len) return { line: line + 1, chars: 0, done: line + 1 >= lengths.length };
  return { line, chars, done: false };
}
