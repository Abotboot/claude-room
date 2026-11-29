/**
 * Screenshots of the newer features (item cards, themes, GitHub rack, conversation, command
 * palette), taken from an office started in the spec with made-up data. Run by
 * `pnpm screenshots` after `pnpm build`; never part of `pnpm e2e`.
 */
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: /\.shot\.ts$/,
  timeout: 120_000,
  workers: 1,
  reporter: 'line',
  use: {
    viewport: { width: 1440, height: 810 },
    deviceScaleFactor: 1,
  },
});
