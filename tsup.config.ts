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
    // Standalone hooks: zero dependencies, copied to ~/.claude-room/ (emit.mjs, permission.mjs, message.mjs)
    entry: {
      emit: 'src/cli/emit.ts',
      permission: 'src/cli/permission.ts',
      message: 'src/cli/message.ts',
    },
    format: ['esm'],
    platform: 'node',
    target: 'node18',
    outDir: 'dist',
    outExtension: () => ({ js: '.mjs' }),
    clean: false,
    // Each hook file is copied alone, so it must not import a shared chunk.
    splitting: false,
    noExternal: [/.*/],
  },
  {
    // The office copy in ~/.claude-room/app/ that the hook starts: ws and zod live inside it,
    // so it keeps working after the npx cache is cleaned.
    entry: { office: 'src/cli/office.ts' },
    format: ['esm'],
    platform: 'node',
    target: 'node18',
    outDir: 'dist',
    outExtension: () => ({ js: '.mjs' }),
    clean: false,
    splitting: false,
    noExternal: [/.*/],
    // ws is CommonJS and calls require() for Node built-ins; give the ESM bundle a real one.
    banner: {
      js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
    },
  },
]);
