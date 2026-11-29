import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AA_LARGE, AA_TEXT, contrast, luminance, parseHex } from '../web/src/look/contrast';
import {
  PAGE_THEMES,
  PAGE_THEME_LABEL,
  isPageTheme,
  pickPageTheme,
} from '../web/src/look/page-theme';

describe('pickPageTheme', () => {
  it('a saved theme wins', () => {
    expect(pickPageTheme('dark', false)).toBe('dark');
    expect(pickPageTheme('contrast', false)).toBe('contrast');
    expect(pickPageTheme('cream', true)).toBe('cream');
  });
  it('nothing saved: Cream, or High contrast when the system asks for more contrast', () => {
    expect(pickPageTheme(null, false)).toBe('cream');
    expect(pickPageTheme(null, true)).toBe('contrast');
  });
  it('ignores junk', () => {
    expect(pickPageTheme('neon', false)).toBe('cream');
    expect(pickPageTheme('', true)).toBe('contrast');
    expect(isPageTheme(3)).toBe(false);
  });
  it('labels are plain words', () => {
    expect(PAGE_THEMES.map((t) => PAGE_THEME_LABEL[t])).toEqual(['Cream', 'Dark', 'High contrast']);
  });
});

describe('contrast maths', () => {
  it('black on white is 21:1 and a colour on itself is 1:1', () => {
    expect(contrast('#000', '#fff')).toBeCloseTo(21, 5);
    expect(contrast('#d97757', '#d97757')).toBe(1);
  });
  it('parses short and long hex and refuses the rest', () => {
    expect(parseHex('#abc')).toEqual([170, 187, 204]);
    expect(parseHex('#2A1D1A')).toEqual([42, 29, 26]);
    expect(() => parseHex('red')).toThrow();
    expect(luminance([255, 255, 255])).toBeCloseTo(1, 5);
  });
});

/** Token values per theme from themes.css; dark and contrast inherit what they leave out. */
function themeTokens(): Record<string, Record<string, string>> {
  const css = readFileSync(join(__dirname, '../web/src/themes.css'), 'utf8');
  const blocks: Record<string, Record<string, string>> = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const name = /data-page-theme='(\w+)'/.exec(m[1] ?? '')?.[1] ?? 'cream';
    const vars: Record<string, string> = {};
    for (const d of (m[2] ?? '').matchAll(/--([\w-]+):\s*([^;]+);/g))
      vars[d[1] ?? ''] = (d[2] ?? '').trim();
    blocks[name] = vars;
  }
  const cream = blocks.cream ?? {};
  return Object.fromEntries(PAGE_THEMES.map((t) => [t, { ...cream, ...blocks[t] }]));
}

// [text, background, minimum]: every pairing the page actually draws text with.
const PAIRS: ReadonlyArray<readonly [string, string, number]> = [
  ['text', 'bg', AA_TEXT],
  ['text', 'panel', AA_TEXT],
  ['muted', 'bg', AA_TEXT],
  ['muted', 'panel', AA_TEXT],
  ['cream', 'bg', AA_TEXT],
  ['accent', 'bg', AA_TEXT],
  ['accent', 'panel', AA_TEXT],
  ['on-accent', 'accent', AA_TEXT],
  ['ink', 'ok', AA_TEXT],
  ['ink', 'cream', AA_TEXT],
  ['card-ink', 'card', AA_TEXT],
  ['card-ink', 'card-sunk', AA_TEXT],
  ['card-ink', 'field', AA_TEXT],
  ['card-ink', 'paper', AA_TEXT],
  ['card-ink', 'bubble-you', AA_TEXT],
  ['card-ink', 'bubble-sent', AA_TEXT],
  ['card-muted', 'card', AA_TEXT],
  ['card-muted', 'card-sunk', AA_TEXT],
  ['card-muted', 'paper', AA_TEXT],
  ['card-muted', 'bubble-you', AA_TEXT],
  ['accent-dark', 'card', AA_TEXT],
  ['accent-dark', 'card-sunk', AA_TEXT],
  ['card-ok', 'card', AA_TEXT],
  ['card-bad', 'card', AA_TEXT],
  ['card-bad', 'paper', AA_TEXT],
  ['text', 'alert-row', AA_TEXT],
  ['focus', 'bg', AA_LARGE],
  ['field-line', 'field', AA_LARGE],
  ['field-line', 'card', AA_LARGE],
];

describe('every page theme is readable (WCAG AA)', () => {
  const tokens = themeTokens();
  it.each(PAGE_THEMES)('%s defines every colour as plain hex', (t) => {
    for (const name of new Set(PAIRS.flatMap(([a, b]) => [a, b])))
      expect(tokens[t]?.[name], `${t} --${name}`).toMatch(/^#[0-9a-f]{6}$/i);
  });
  it.each(PAGE_THEMES)('%s text meets AA', (t) => {
    for (const [fg, bg, min] of PAIRS) {
      const ratio = contrast(tokens[t]?.[fg] ?? '#000', tokens[t]?.[bg] ?? '#000');
      expect(ratio, `${t}: --${fg} on --${bg}`).toBeGreaterThanOrEqual(min);
    }
  });
  it('the themes really differ', () => {
    expect(tokens.dark?.card).not.toBe(tokens.cream?.card);
    expect(tokens.contrast?.bg).toBe('#000000');
  });
});
