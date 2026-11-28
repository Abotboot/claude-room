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
        'web/src/monitor/view.ts',
        'web/src/scene/energy.ts',
        'web/src/ui/sidebar-meta.ts',
        'web/src/scene/fx.ts',
        'web/src/audio/cues.ts',
        'web/src/audio/lofi.ts',
        'web/src/audio/prefs.ts',
        'web/src/ui/viewMode.ts',
        'web/src/replay/clock.ts',
        'web/src/replay/history.ts',
        'web/src/ui/notify.ts',
        'web/src/scene/board.ts',
        'web/src/ui/selection.ts',
        'web/src/scene/rooms.ts',
        'web/src/ui/room-choice.ts',
        'web/src/scene/flight.ts',
        'web/src/scene/links.ts',
        'web/src/stats/record.ts',
      ],
      exclude: ['src/cli/index.ts', 'src/cli/ui.ts'],
      thresholds: { lines: 80, functions: 80, branches: 75, statements: 80 },
    },
  },
});
