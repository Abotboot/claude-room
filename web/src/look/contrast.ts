/**
 * WCAG 2 contrast maths for the page themes. Pure: used by the tests that check every theme's
 * text stays readable (AA: 4.5:1 for body text, 3:1 for large text and borders).
 */

export type Rgb = readonly [number, number, number];

/** AA for normal text. */
export const AA_TEXT = 4.5;
/** AA for large text and for the non-text parts people need to see (borders, focus rings). */
export const AA_LARGE = 3;

/** `#abc` or `#aabbcc` to 0..255 channels; anything else is refused. */
export function parseHex(hex: string): Rgb {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m?.[1]) throw new Error(`Not a hex colour: ${hex}`);
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as unknown as Rgb;
}

const channel = (v: number): number => {
  const c = Math.min(255, Math.max(0, v)) / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** Relative luminance, 0 (black) to 1 (white). */
export const luminance = ([r, g, b]: Rgb): number =>
  0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

/** Contrast ratio between two colours, 1 to 21. */
export function contrast(a: Rgb | string, b: Rgb | string): number {
  const la = luminance(typeof a === 'string' ? parseHex(a) : a);
  const lb = luminance(typeof b === 'string' ? parseHex(b) : b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}
