import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The README is the product page. These checks keep it honest: every picture and local link
 * it points to exists, every CLI flag is documented, and the sections people look for are there.
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const README = readFileSync(join(ROOT, 'README.md'), 'utf8');
/** README without HTML comments, so placeholders don't count as real links. */
const VISIBLE = README.replace(/<!--[\s\S]*?-->/g, '');

const markdownTargets = [...VISIBLE.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((m) => m[1]!);
const htmlTargets = [...VISIBLE.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]!);
const localTargets = [...markdownTargets, ...htmlTargets]
  .filter((t) => !/^(https?:|mailto:|#)/.test(t))
  .map((t) => t.split('#')[0]!);
const headings = [...README.matchAll(/^#{2,3} (.+)$/gm)].map((m) => m[1]!.trim());

describe('README', () => {
  it('starts with the banner and the unofficial-project note', () => {
    expect(README.split('\n')[0]).toContain('docs/banner-1280x640.png');
    expect(README).toMatch(/not affiliated with Anthropic/i);
  });

  it('has the sections people look for', () => {
    for (const h of [
      'Quick start',
      'What you see',
      'Features',
      'Privacy & safety',
      'Uninstall',
      'FAQ and troubleshooting',
      'Development',
      'Credits',
    ]) {
      expect(headings, h).toContain(h);
    }
  });

  it('quick start is one command', () => {
    expect(README).toMatch(/```bash\nnpx claude-room\n```/);
  });

  it('maps animations to what Claude is doing in a table', () => {
    const section = README.split('## What you see')[1]?.split('\n## ')[0] ?? '';
    const rows = section.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| -'));
    expect(rows.length).toBeGreaterThanOrEqual(10);
  });

  it('points only at local files that exist', () => {
    expect(localTargets.length).toBeGreaterThan(0);
    for (const target of localTargets) {
      expect(existsSync(join(ROOT, decodeURI(target))), target).toBe(true);
    }
  });

  it('shows fresh screenshots from docs/screenshots', () => {
    const shots = localTargets.filter((t) => t.startsWith('docs/screenshots/'));
    expect(new Set(shots).size).toBeGreaterThanOrEqual(6);
    for (const shot of shots) expect(shot).toMatch(/\.png$/);
  });

  it('every image has alt text', () => {
    for (const m of VISIBLE.matchAll(/!\[([^\]]*)\]\(/g)) expect(m[1]!.trim()).not.toBe('');
    for (const m of VISIBLE.matchAll(/<img\b[^>]*>/g)) expect(m[0]).toMatch(/alt="[^"]+"/);
  });

  it('keeps a placeholder for the demo GIF', () => {
    expect(README).toMatch(/<!--(?:(?!-->)[\s\S])*demo GIF(?:(?!-->)[\s\S])*-->/i);
  });

  it('documents every CLI command and flag from the help text', () => {
    const cli = readFileSync(join(ROOT, 'src/cli/index.ts'), 'utf8');
    const help = cli.split('const HELP = `')[1]!.split('`;')[0]!;
    const flags = new Set([...help.matchAll(/(--[a-z][a-z-]*)/g)].map((m) => m[1]!));
    const commands = [...help.matchAll(/npx claude-room (\w+)/g)].map((m) => m[1]!);
    for (const flag of flags) expect(README, flag).toContain(flag);
    for (const cmd of commands) expect(README, cmd).toContain(`claude-room ${cmd}`);
  });

  it('documents every page URL switch', () => {
    for (const q of ['?demo', '?kiosk=1', '?overlay=1', '?replay', '?phone=1']) {
      expect(README, q).toContain(q);
    }
  });

  it('credits the font licenses', () => {
    expect(README).toContain('SIL Open Font License');
    expect(README).toContain('web/public/assets/fonts/LICENSE-fonts.txt');
  });
});
