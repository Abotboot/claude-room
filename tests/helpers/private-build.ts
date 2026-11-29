/**
 * Builds a bundle from source into a private temp folder, the way tsup.config.ts builds dist/,
 * so a test never runs a stale bundle or copies a file another test's build is rewriting.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'tsup';

const REQUIRE_BANNER =
  "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);";

/** Builds `<name>.mjs` from `entry` into a fresh temp folder; returns the folder. */
export async function privateBuild(name: string, entry: string): Promise<string> {
  const out = mkdtempSync(join(tmpdir(), `claude-room-${name}-build-`));
  await build({
    entry: { [name]: entry },
    format: ['esm'],
    platform: 'node',
    target: 'node18',
    outDir: out,
    outExtension: () => ({ js: '.mjs' }),
    splitting: false,
    noExternal: [/.*/],
    silent: true,
    config: false,
    // The office bundles ws, which is CommonJS and calls require(); hooks do not need it.
    ...(name === 'office' ? { banner: { js: REQUIRE_BANNER } } : {}),
  });
  return out;
}
