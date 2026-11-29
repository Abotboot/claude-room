/**
 * Names for a card's buttons, links and pickers that stay the same when the card is rebuilt
 * with fresh numbers, so keyboard focus can find its way back to the same control. Pure.
 */
export type FocusKeys = (base: string) => string;

/** A fresh namer for one build: repeats of a name get #2, #3… in the order they are drawn. */
export function focusKeys(): FocusKeys {
  const seen = new Map<string, number>();
  return (base) => {
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}#${n}`;
  };
}
