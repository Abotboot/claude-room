/** The plain words behind a stuck flag. Pure, so it is unit tested. */

export type StuckReason = 'same-error' | 'edit-loop' | 'quiet';

const MIN = 60_000;

/** "1 minute", "6 minutes": never "0 minutes". */
export function minutes(ms: number): string {
  const n = Math.max(1, Math.round(ms / MIN));
  return n === 1 ? '1 minute' : `${n} minutes`;
}

/**
 * The "why" line, with and without the command or file name. `label` is already redacted and
 * capped (it is the agent's activity label); null means it is not known or must stay hidden.
 */
export function stuckText(
  reason: StuckReason,
  count: number,
  spanMs: number,
  label: string | null,
): { readonly reason: StuckReason; readonly text: string; readonly plain: string } {
  const span = minutes(spanMs);
  switch (reason) {
    case 'same-error': {
      const plain = `The same step failed ${count} times in ${span}`;
      return { reason, plain, text: label ? `${label} failed ${count} times in ${span}` : plain };
    }
    case 'edit-loop': {
      const tail = `${count} times in ${span}, with failures in between`;
      const plain = `Edited the same file ${tail}`;
      return { reason, plain, text: label ? `Edited ${label} ${tail}` : plain };
    }
    case 'quiet': {
      const plain = `Nothing new for ${span}`;
      return { reason, plain, text: plain };
    }
  }
}
