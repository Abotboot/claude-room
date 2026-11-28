import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: [
        'src/**/*.ts',
        'web/src/scene/pathfinding.ts',
        'web/src/scene/targets.ts',
        'web/src/monitor/diff.ts',
        'web/src/monitor/typing.ts',
        'web/src/monitor/highlight.ts',
        'web/src/monitor/screen.ts',
      ],
      exclude: ['src/cli/index.ts', 'src/cli/ui.ts'],
      thresholds: { lines: 80, functions: 80, branches: 75, statements: 80 },
    },
  },
});
