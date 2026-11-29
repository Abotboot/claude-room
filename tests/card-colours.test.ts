import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AA_LARGE, AA_TEXT, contrast } from '../web/src/look/contrast';
import { PAGE_THEMES } from '../web/src/look/page-theme';

/** Windows checks files out with CRLF line endings; the rule matching below expects LF. */
const read = (rel: string): string =>
  readFileSync(join(__dirname, '../web/src', rel), 'utf8').replace(/\r\n/g, '\n');

/** The declarations of one top-level rule, e.g. rule(css, '.swatch'). */
function rule(css: string, selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`).exec(css);
  if (!m?.[1]) throw new Error(`No rule for ${selector}`);
  return m[1];
}
const prop = (block: string, name: string): string =>
  new RegExp(`(?:^|[;\\s])${name}:\\s*([^;]+);`).exec(block)?.[1]?.trim() ?? '';

/** Token values per theme from themes.css; dark and contrast inherit what they leave out. */
function themeTokens(): Record<string, Record<string, string>> {
  const blocks: Record<string, Record<string, string>> = {};
  for (const m of read('themes.css').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const name = /data-page-theme='(\w+)'/.exec(m[1] ?? '')?.[1] ?? 'cream';
    const vars: Record<string, string> = {};
    for (const d of (m[2] ?? '').matchAll(/--([\w-]+):\s*([^;]+);/g))
      vars[d[1] ?? ''] = (d[2] ?? '').trim();
    blocks[name] = vars;
  }
  return Object.fromEntries(PAGE_THEMES.map((t) => [t, { ...blocks.cream, ...blocks[t] }]));
}

describe('the monitor bezel never changes colour, so its text must not either', () => {
  const css = read('monitor/monitor.css');
  const bezel = prop(rule(css, '.monitor'), 'background');
  it('the bezel is a fixed hex', () => expect(bezel).toMatch(/^#[0-9a-f]{6}$/i));
  it('the name line is fixed dark ink that meets AA on the bezel', () => {
    const who = prop(rule(css, '.monitor-who'), 'color');
    expect(who, 'a theme token would follow the page theme, not the bezel').toMatch(
      /^#[0-9a-f]{6}$/i,
    );
    expect(contrast(who, bezel)).toBeGreaterThanOrEqual(AA_TEXT);
  });
});

describe('character colour swatches stay outlined on the settings card', () => {
  const tokens = themeTokens();
  const border = prop(rule(read('style.css'), '.swatch'), 'border');
  const token = /var\(--([\w-]+)\)/.exec(border)?.[1] ?? '';
  it.each(PAGE_THEMES)('%s: swatch border is visible on --card', (t) => {
    const ratio = contrast(tokens[t]?.[token] ?? '#000', tokens[t]?.card ?? '#000');
    expect(ratio, `${t}: --${token} on --card`).toBeGreaterThanOrEqual(AA_LARGE);
  });
});

describe('the stats card draws text with card tokens, not sidebar ones', () => {
  const css = read('stats/stats.css');
  it('no colour on the stats card uses --muted, --text or --warn', () => {
    const colours = [...css.matchAll(/(?:^|[;\s{])color:\s*([^;]+);/g)].map((m) => m[1] ?? '');
    for (const c of colours) expect(c).not.toMatch(/var\(--(muted|text|warn)\)/);
  });
  it('badge lines use --card-muted at full strength', () => {
    expect(prop(rule(css, '.badge-hint,\n.badge-unlock'), 'color')).toBe('var(--card-muted)');
    expect(prop(rule(css, '.badge'), 'opacity')).toBe('');
  });
});
