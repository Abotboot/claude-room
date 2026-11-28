import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const PORT = 4799;
// Isolated homes: the e2e server must never read or touch the real ~/.claude settings.
const home = mkdtempSync(join(tmpdir(), 'claude-room-e2e-'));

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 1440, height: 810 } },
  webServer: {
    command: `node dist/cli.js start --no-open --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/health`,
    reuseExistingServer: false,
    env: {
      CLAUDE_ROOM_HOME: join(home, '.claude-room'),
      CLAUDE_CONFIG_DIR: join(home, '.claude'),
      CLAUDE_ROOM_PORT: String(PORT),
    },
  },
});
