import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The README is the product page. These checks keep it honest: every picture and local link
 * it points to exists, every CLI flag is documented, and the sections people look for are there.
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const README = readFileSync(join(ROOT, 'README.md'), 'utf8').replace(/\r\n/g, '\n');
/** README without HTML comments, so placeholders don't count as real links. */
const VISIBLE = README.replace(/<!--[\s\S]*?-->/g, '');

const markdownTargets = [...VISIBLE.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((m) => m[1]!);
const htmlTargets = [...VISIBLE.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]!);
const localTargets = [...markdownTargets, ...htmlTargets]
  .filter((t) => !/^(https?:|mailto:|#)/.test(t))
  .map((t) => t.split('#')[0]!);
const headings = [...README.matchAll(/^#{2,3} (.+)$/gm)].map((m) => m[1]!.trim());
const PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  engines: { node: string };
  repository?: { url?: string } | string;
};
const CLI_SRC = readFileSync(join(ROOT, 'src/cli/index.ts'), 'utf8');
const HELP = CLI_SRC.split('const HELP = `')[1]!.split('`;')[0]!;
const flagsIn = (text: string): Set<string> =>
  new Set([...text.matchAll(/(?<![\w-])(--[a-z][a-z-]*)/g)].map((m) => m[1]!));
/** README code blocks and inline code, where real CLI flags live. */
const README_CODE = [
  ...[...VISIBLE.matchAll(/```[a-z]*\n([\s\S]*?)```/g)].map((m) => m[1]!),
  ...[...VISIBLE.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]!),
]
  .map((block) => block.replace(/#.*$/gm, ''))
  .join('\n');
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MIN_SHOT_BYTES = 10_000;
/** Flags of other tools shown in the README (claude --plugin-dir). */
const PNPM_FLAGS = new Set<string>(['--plugin-dir']);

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
      'Troubleshooting',
      'Development',
      'Credits',
    ]) {
      expect(headings, h).toContain(h);
    }
  });

  it('lists the main features under Features', () => {
    for (const h of [
      'Rooms',
      'Boss queue',
      'Monitor zoom',
      'Energy, cost and hats',
      'Whiteboard and tasks',
      'Celebrations and couriers',
      'Replay',
      'Day stats and recording',
      'Character editor',
      'Privacy, kiosk and stream overlay',
      'Sounds',
      'Phone view (opt-in)',
    ]) {
      expect(headings, h).toContain(h);
    }
  });

  it('documents approve from the screen as opt-in, with its security model', () => {
    expect(headings).toContain('Approve from the screen (opt-in)');
    expect(headings).toContain('Approve from the screen security');
    expect(README).toContain('--approve-from-screen');
    expect(README).toContain('approvals.log');
    expect(README).toMatch(/Off by default/);
  });

  it('states the Node version from package.json engines', () => {
    const min = PKG.engines.node.replace(/^>=\s*/, '');
    expect(README).toContain(`Needs Node ${min} or newer`);
  });

  it('states the boss-desk wait times the characters use', () => {
    // The wait times live with the other still-pose rules in character-parts.ts.
    const character = readFileSync(join(ROOT, 'web/src/scene/character-parts.ts'), 'utf8');
    const ms = (name: string): number =>
      Number(new RegExp(`const ${name} = ([\\d_]+);`).exec(character)![1]!.replace(/_/g, ''));
    const tapSeconds = ms('ASK_TAP_MS') / 1000;
    const sleepMinutes = ms('ASK_SLEEP_MS') / 60_000;
    expect(README).toContain(`${tapSeconds} seconds, then ${sleepMinutes} minutes`);
  });

  it('troubleshooting covers the real failure cases, each with its fix', () => {
    const section = README.split('\n## Troubleshooting\n')[1]?.split('\n## ')[0] ?? '';
    const cases: Record<string, string[]> = {
      'Hooks not firing': ['npx claude-room install', 'Hooks installed (none)'],
      'Port busy': ['CLAUDE_ROOM_PORT=4778', 'npx claude-room --port 4778'],
      'Nobody walks in': ['The hooks send events to port', '**All**'],
      'Messages not listening': ['--messages-from-screen', 'server.json is missing'],
      'gh not logged in': ['gh auth login', 'gh auth refresh -s notifications'],
      'Phone view not loading': ['npx claude-room --lan', 'same Wi-Fi'],
    };
    for (const [title, fixes] of Object.entries(cases)) {
      const body = section.split(`\n### ${title}\n`)[1]?.split('\n### ')[0] ?? '';
      expect(body, title).not.toBe('');
      for (const fix of fixes) expect(body, `${title}: ${fix}`).toContain(fix);
    }
  });

  it('troubleshooting quotes what the doctor and the GitHub card really say', () => {
    const doctor = readFileSync(join(ROOT, 'src/cli/doctor-checks.ts'), 'utf8');
    const errors = readFileSync(join(ROOT, 'src/server/github/errors.ts'), 'utf8');
    const composer = readFileSync(join(ROOT, 'web/src/ui/MessageComposer.ts'), 'utf8');
    for (const quote of [
      'Hooks installed (none)',
      'server.json is missing, so the opt-in hooks stay silent',
      'Messages from the screen: the hook was changed by hand',
    ])
      expect(doctor, quote).toContain(quote);
    expect(errors).toContain('The GitHub CLI is not logged in. Run: gh auth login');
    expect(composer).toContain('Not listening right now');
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

  it('screenshots are real, non-empty PNGs', () => {
    const dir = join(ROOT, 'docs/screenshots');
    const files = readdirSync(dir).filter((f) => f.endsWith('.png'));
    expect(files.length).toBeGreaterThanOrEqual(6);
    for (const f of files) {
      const path = join(dir, f);
      expect(statSync(path).size, f).toBeGreaterThan(MIN_SHOT_BYTES);
      expect(readFileSync(path).subarray(0, 8).equals(PNG_MAGIC), f).toBe(true);
    }
  });

  it('names the GitHub repository so npm can show the relative images', () => {
    const repo = typeof PKG.repository === 'string' ? PKG.repository : PKG.repository?.url;
    expect(repo).toMatch(/github\.com\/[^/]+\/claude-room(\.git)?$/);
  });

  it('every image has alt text', () => {
    for (const m of VISIBLE.matchAll(/!\[([^\]]*)\]\(/g)) expect(m[1]!.trim()).not.toBe('');
    for (const m of VISIBLE.matchAll(/<img\b[^>]*>/g)) expect(m[0]).toMatch(/alt="[^"]+"/);
  });

  it('shows the demo GIF, kept small enough for GitHub to load quickly', () => {
    expect(README).toContain('<img src="docs/demo.gif"');
    const gif = join(ROOT, 'docs/demo.gif');
    expect(existsSync(gif)).toBe(true);
    expect(statSync(gif).size).toBeLessThan(5 * 1024 * 1024);
  });

  it('documents every CLI command and flag from the help text', () => {
    const commands = [...HELP.matchAll(/npx claude-room (\w+)/g)].map((m) => m[1]!);
    for (const flag of flagsIn(HELP)) expect(README, flag).toContain(flag);
    for (const cmd of commands) expect(README, cmd).toContain(`claude-room ${cmd}`);
  });

  it('only mentions CLI flags that the help text knows', () => {
    const known = flagsIn(HELP);
    const readmeFlags = [...flagsIn(README_CODE)].filter((f) => !PNPM_FLAGS.has(f));
    expect(readmeFlags.length).toBeGreaterThan(0);
    for (const flag of readmeFlags) expect(known, flag).toContain(flag);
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
