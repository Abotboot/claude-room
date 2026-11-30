/**
 * A tiny 3×5 pixel font for the score board in the office (digits and the few letters it
 * needs), so the board is drawn with plain rectangles like the rest of the kit. Pure.
 */
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  '0': ['###', '#.#', '#.#', '#.#', '###'],
  '1': ['.#.', '##.', '.#.', '.#.', '###'],
  '2': ['###', '..#', '###', '#..', '###'],
  '3': ['###', '..#', '.##', '..#', '###'],
  '4': ['#.#', '#.#', '###', '..#', '..#'],
  '5': ['###', '#..', '###', '..#', '###'],
  '6': ['###', '#..', '###', '#.#', '###'],
  '7': ['###', '..#', '.#.', '.#.', '.#.'],
  '8': ['###', '#.#', '###', '#.#', '###'],
  '9': ['###', '#.#', '###', '..#', '###'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  '-': ['...', '...', '###', '...', '...'],
  ' ': ['...', '...', '...', '...', '...'],
};

export const GLYPH_W = 3;
export const GLYPH_H = 5;

/** Cells to fill for a line of text, in glyph pixels (one gap between letters). */
export function textCells(text: string): readonly (readonly [number, number])[] {
  const out: [number, number][] = [];
  [...text.toUpperCase()].forEach((ch, i) => {
    const rows = GLYPHS[ch] ?? GLYPHS[' '] ?? [];
    rows.forEach((row, y) => {
      [...row].forEach((c, x) => {
        if (c === '#') out.push([i * (GLYPH_W + 1) + x, y]);
      });
    });
  });
  return out;
}

/** Width of a line of text in glyph pixels. */
export const textWidth = (text: string): number =>
  text.length === 0 ? 0 : text.length * (GLYPH_W + 1) - 1;

/** A score that fits the board: five digits at most. */
export const boardNumber = (n: number): string =>
  String(Math.min(99_999, Math.max(0, Math.floor(n))));
