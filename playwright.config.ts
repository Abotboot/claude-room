import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';
import { buildCommand, messageHookEntry } from './src/cli/hooks-config';

const PORT = 4799;
// Isolated homes: the e2e server must never read or touch the real ~/.claude settings.
// Workers inherit it, so specs can read the server's files (the approvals audit log).
process.env.CLAUDE_ROOM_E2E_HOME ??= mkdtempSync(join(tmpdir(), 'claude-room-e2e-'));
const home = process.env.CLAUDE_ROOM_E2E_HOME;
// Messages from the screen are on here (as `install --messages-from-screen` leaves it), in the
// temp settings only. The server copies message.mjs next to its server.json at start.
const settings = join(home, '.claude', 'settings.json');
if (!existsSync(settings)) {
  mkdirSync(join(home, '.claude', 'projects'), { recursive: true });
  const command = buildCommand(join(home, '.claude-room', 'message.mjs'));
  writeFileSync(settings, JSON.stringify({ hooks: { Stop: [messageHookEntry(command)] } }));
}

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  // All specs share one server and its boss queue, so they run one file at a time, in name
  // order: boss-walk needs the empty office it starts with. Approve from the screen runs
  // last, so no other agent is in the queue then.
  workers: 1,
  fullyParallel: false,
  projects: [
    { name: 'office', testIgnore: /approve\.spec\.ts/ },
    { name: 'approve', testMatch: /approve\.spec\.ts/, dependencies: ['office'] },
  ],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 810 },
    // The first-visit welcome is seen already, so it never sits over what a spec clicks.
    // welcome.spec.ts starts from a fresh browser to test it. The browser already knows the
    // office levels, so it starts in the garage like a new one (level.spec tests the older one).
    storageState: {
      cookies: [],
      // The shared server, and the offices busy.spec (4797) and recovery.spec (4798) start.
      origins: [PORT, 4797, 4798]
        .flatMap((port) => [`http://localhost:${port}`, `http://127.0.0.1:${port}`])
        .map((origin) => ({
          origin,
          localStorage: [
            { name: 'claude-room.welcomed', value: '1' },
            { name: 'claude-room.levels-since', value: '1' },
          ],
        })),
    },
  },
  webServer: {
    command: `node dist/cli.js start --no-open --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/health`,
    reuseExistingServer: false,
    env: {
      CLAUDE_ROOM_HOME: join(home, '.claude-room'),
      CLAUDE_CONFIG_DIR: join(home, '.claude'),
      CLAUDE_ROOM_PORT: String(PORT),
      // Screen approvals give up quickly here, so the terminal fallback is quick to test. CI
      // renders slowly (no GPU), so it gets more time to show the card and take the click.
      CLAUDE_ROOM_APPROVAL_WAIT_MS: process.env.CI ? '15000' : '4000',
    },
  },
});
