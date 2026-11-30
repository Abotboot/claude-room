import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * The games add-on is optional: none of its code may be in the page's main bundle, and the
 * switch that loads it may only add a little. The page is built fresh (never a stale dist)
 * into a private folder, with Vite's manifest to follow the imports.
 */

/**
 * The main entry file of the branch base (feat/fun at 062df90), in bytes, plus 7,177 bytes
 * from splitting boot() into web/src/boot (shared state reads become property names, which
 * the minifier keeps). That split is not games code, so the games budget below is unchanged.
 */
const MAIN_BASE_BYTES = 808_772 + 7_177;
/** What the games switch, the shop hook and the palette entries may add to it. */
const MAIN_GROWTH_LIMIT = 5 * 1024;
/** A name only the shop's catalog has: it must be in the games file, never the main one. */
const GAMES_MARKER = 'Velvet thrones';
/** Words only a daily puzzle has: they belong in the puzzle file alone. */
const PUZZLE_MARKER = 'cherry-pick copies just that one commit';

interface Chunk {
  readonly file: string;
  readonly src?: string;
  readonly isEntry?: boolean;
  readonly imports?: readonly string[];
  readonly dynamicImports?: readonly string[];
}
type Manifest = Readonly<Record<string, Chunk>>;

let out = '';
let manifest: Manifest = {};

beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), 'claude-room-games-bundle-'));
  execFileSync(
    'pnpm',
    [
      'exec',
      'vite',
      'build',
      '--config',
      'vite.config.ts',
      '--outDir',
      out,
      '--emptyOutDir',
      '--manifest',
    ],
    { stdio: 'ignore', shell: process.platform === 'win32' }, // pnpm is pnpm.cmd on Windows
  );
  manifest = JSON.parse(readFileSync(join(out, '.vite', 'manifest.json'), 'utf8')) as Manifest;
}, 180_000);
afterAll(() => rmSync(out, { recursive: true, force: true }));

/** Every chunk the entry loads up front: its static imports, and theirs. */
function staticClosure(m: Manifest, key: string, seen = new Set<string>()): Set<string> {
  if (seen.has(key)) return seen;
  seen.add(key);
  for (const next of m[key]?.imports ?? []) staticClosure(m, next, seen);
  return seen;
}

const entryKey = (m: Manifest): string => {
  const key = Object.keys(m).find((k) => m[k]?.isEntry);
  if (!key) throw new Error('no entry in the manifest');
  return key;
};

describe('the games add-on bundle', () => {
  it('keeps every games file out of what the page loads up front', () => {
    const upFront = [...staticClosure(manifest, entryKey(manifest))];
    expect(upFront.filter((k) => k.includes('src/games/'))).toEqual([]);
    expect(upFront.map((k) => manifest[k]?.file ?? '').filter((f) => f.includes('games-'))).toEqual(
      [],
    );
  });

  it('reaches the games only through one dynamic import', () => {
    const entry = manifest[entryKey(manifest)];
    const games = (entry?.dynamicImports ?? []).filter((k) => k.includes('src/games/'));
    expect(games).toEqual(['src/games/index.ts']);
    expect(manifest['src/games/index.ts']?.file).toMatch(/^assets\/games-/);
  });

  it('keeps the arcade in its own file, fetched only when the cabinet opens', () => {
    const arcade = 'src/games/arcade/Arcade.ts';
    expect(manifest['src/games/index.ts']?.dynamicImports).toContain(arcade);
    expect([...staticClosure(manifest, 'src/games/index.ts')]).not.toContain(arcade);
    expect(manifest[arcade]?.file).toMatch(/^assets\/games-/);
  });

  it('keeps the puzzles in their own file, fetched only when the puzzle card opens', () => {
    const book = 'src/games/puzzle/puzzle-book.ts';
    expect(manifest['src/games/index.ts']?.dynamicImports).toContain(book);
    expect([...staticClosure(manifest, 'src/games/index.ts')]).not.toContain(book);
    expect(manifest[book]?.file).toMatch(/^assets\/games-/);
    const games = join(out, manifest['src/games/index.ts']?.file ?? '');
    const data = join(out, manifest[book]?.file ?? '');
    expect(readFileSync(games, 'utf8')).not.toContain(PUZZLE_MARKER);
    expect(readFileSync(data, 'utf8')).toContain(PUZZLE_MARKER);
  });

  it('has no games code in the main file, and grows it by less than 5 KB', () => {
    const main = join(out, manifest[entryKey(manifest)]?.file ?? '');
    const games = join(out, manifest['src/games/index.ts']?.file ?? '');
    expect(readFileSync(main, 'utf8')).not.toContain(GAMES_MARKER);
    expect(readFileSync(games, 'utf8')).toContain(GAMES_MARKER);
    expect(statSync(main).size - MAIN_BASE_BYTES).toBeLessThan(MAIN_GROWTH_LIMIT);
  });
});
