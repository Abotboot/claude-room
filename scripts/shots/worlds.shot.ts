/**
 * README screenshots of the drawn office worlds: each starter world at a time of day that shows
 * it off, with six agents at work. Starts its own office in this process with throwaway folders
 * (no GitHub, no network) and saves PNGs to docs/screenshots. Port 4777 is never used.
 */
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { startServer, type RoomServer } from '../../src/server/server';
import { AGENTS, WEB } from './fixtures';

const PORT = Number(process.env.WORLD_SHOTS_PORT ?? 4807);
const OUT = resolve('docs/screenshots');
const BASE = `http://localhost:${PORT}`;

/** Each world at its best time of day. */
const SHOTS = [
  { world: 'space-station', theme: 'night' },
  { world: 'cozy-cabin', theme: 'morning' },
  { world: 'cozy-cabin', theme: 'night' },
  { world: 'cyberpunk-loft', theme: 'night' },
] as const;

/** A sixth agent, so every desk row has company. */
const EXTRA = {
  session: 'shots-sixth',
  cwd: WEB,
  prompt: 'Tidy the footer links.',
  steps: [
    { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: 'Footer.tsx' } },
  ],
};

let server: RoomServer | null = null;
let home = '';

test.beforeAll(async () => {
  home = mkdtempSync(join(tmpdir(), 'claude-room-shots-worlds-'));
  server = await startServer({
    port: PORT,
    webDir: resolve('dist/web'),
    transcripts: { root: join(home, 'projects') },
    hookSecret: randomBytes(24).toString('base64url'),
    messages: { logFile: null },
  });
});

test.afterAll(async () => {
  await server?.close();
  if (home) rmSync(home, { recursive: true, force: true });
});

async function feed(request: APIRequestContext) {
  for (const a of [...AGENTS, EXTRA]) {
    const base = { session_id: a.session, cwd: a.cwd };
    const events = [
      { hook_event_name: 'SessionStart', source: 'startup' },
      { hook_event_name: 'UserPromptSubmit', prompt: a.prompt },
      ...a.steps,
    ];
    for (const e of events) {
      const res = await request.post(`${BASE}/event`, { data: { ...base, ...e } });
      expect(res.status()).toBe(204);
    }
  }
}

async function lighting(page: Page, theme: string) {
  await page.locator('#settings-toggle').click();
  await page.locator(`.seg.lighting button[data-theme="${theme}"]`).click();
  await page.locator('#settings-close').click();
}

test('README screenshots of the office worlds', async ({ page, request }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('claude-room.welcomed', '1');
    } catch {
      // no storage: the welcome would show, the spec then fails loudly
    }
  });
  await page.goto(`${BASE}/?test`);
  await expect(page.locator('#status')).toHaveText('live');
  await feed(request);
  for (const { world, theme } of SHOTS) {
    await page.goto(`${BASE}/?test&world=${world}`);
    await expect(page.locator('html')).toHaveAttribute('data-world', world);
    await lighting(page, theme);
    // Long enough for everyone to walk to a desk or an item and get going.
    await page.waitForTimeout(6000);
    await page.screenshot({ path: join(OUT, `world-${world}-${theme}.png`) });
  }
});
