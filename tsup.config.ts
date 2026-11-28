import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: { cli: 'src/cli/index.ts' },
    format: ['esm'],
    platform: 'node',
    target: 'node18',
    outDir: 'dist',
    clean: false,
    banner: { js: '#!/usr/bin/env node' },
  },
  {
    // Standalone hook emitter: zero dependencies, copied to ~/.claude-room/emit.mjs
    entry: { emit: 'src/cli/emit.ts' },
    format: ['esm'],
    platform: 'node',
    target: 'node18',
    outDir: 'dist',
    outExtension: () => ({ js: '.mjs' }),
    clean: false,
    noExternal: [/.*/],
  },
]);
