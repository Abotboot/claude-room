/**
 * The field checks every part of a recipe shares: colours, colour lists and choices. Each
 * mistake becomes a plain note and the field falls back to its default. Pure.
 */
import type { Rgb } from './recipe';

export type Palette = Readonly<Record<string, string>>;
export const HEX = /^#[0-9a-f]{6}$/i;

export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export class Notes {
  readonly list: string[] = [];
  add(text: string): void {
    this.list.push(text);
  }
}

/** '#rrggbb' or a palette name, as a number; null when it is neither. */
export function parseColour(ref: unknown, palette: Palette = {}): Rgb | null {
  if (typeof ref !== 'string') return null;
  const value = HEX.test(ref) ? ref : palette[ref];
  return value && HEX.test(value) ? parseInt(value.slice(1), 16) : null;
}

export function colourField(v: unknown, at: string, fallback: Rgb, pal: Palette, n: Notes): Rgb {
  const c = parseColour(v, pal);
  if (c !== null) return c;
  n.add(
    `${at}: ${JSON.stringify(v)} is not a colour (use "#rrggbb" or a palette name); using the default.`,
  );
  return fallback;
}

export function coloursField(
  v: unknown,
  at: string,
  fallback: readonly Rgb[],
  pal: Palette,
  n: Notes,
): readonly Rgb[] {
  const list = Array.isArray(v) ? v.map((c) => parseColour(c, pal)) : [];
  const good = list.filter((c): c is Rgb => c !== null);
  if (good.length > 0 && good.length === list.length) return good;
  n.add(
    `${at}: needs a list of colours; ${good.length > 0 ? 'kept the good ones' : 'using the default'}.`,
  );
  return good.length > 0 ? good : fallback;
}

export function choiceField(
  v: unknown,
  at: string,
  list: readonly string[],
  fallback: unknown,
  n: Notes,
): unknown {
  if (typeof v === 'string' && list.includes(v)) return v;
  n.add(`${at}: ${JSON.stringify(v)} is not one of ${list.join(', ')}; using ${String(fallback)}.`);
  return fallback;
}

/** A list where every entry is one of `list`; the good ones are kept. */
export function choicesField<T extends string>(
  v: unknown,
  at: string,
  list: readonly T[],
  fallback: readonly T[],
  n: Notes,
): readonly T[] {
  const raw = Array.isArray(v) ? v : [];
  const good = raw.filter((e): e is T => (list as readonly unknown[]).includes(e));
  if (good.length > 0 && good.length === raw.length) return [...new Set(good)];
  n.add(
    `${at}: needs a list from ${list.join(', ')}; ${good.length > 0 ? 'kept the good ones' : 'using the default'}.`,
  );
  return good.length > 0 ? [...new Set(good)] : fallback;
}
