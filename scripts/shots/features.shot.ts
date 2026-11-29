/**
 * README screenshots of the newer features. Starts its own office in this process with
 * throwaway folders and a fake GitHub source (no gh, no network), feeds it made-up hook
 * events and saves PNGs to docs/screenshots. Port 4777 (your live office) is never used.
 */
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { GithubSource } from '../../src/server/github/source';
import { startServer, type RoomServer } from '../../src/server/server';
import { AGENTS, GITHUB, TALKER, writeTranscript } from './fixtures';

const PORT = Number(process.env.SHOTS_PORT ?? 4803);
const OUT = resolve('docs/screenshots');
const BASE = `http://localhost:${PORT}`;

interface Cam {
  scale: number;
  x: number;
  y: number;
}
interface CharView {
  id: string;
  x: number;
  y: number;
  seated: boolean;
  walking: boolean;
}
type Hook = { camera(): Cam; chars(): CharView[] };
const camera = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.camera());
const chars = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.chars());

let server: RoomServer | null = null;
let transcript = '';
// Made in beforeAll, not at load: Playwright also loads this file to list the tests.
let home = '';

test.beforeAll(async () => {
  home = mkdtempSync(join(tmpdir(), 'claude-room-shots-ts-'));
  const projects = join(home, '.claude', 'projects');
  transcript = writeTranscript(projects);
  const source: GithubSource = { load: () => Promise.resolve(GITHUB) };
  server = await startServer({
    port: PORT,
    webDir: resolve('dist/web'),
    transcripts: { root: projects },
    hookSecret: randomBytes(24).toString('base64url'),
    messages: { logFile: null },
    github: { source, intervalMs: 60_000 },
  });
});

test.afterAll(async () => {
  await server?.close();
  if (home) rmSync(home, { recursive: true, force: true });
});

async function feed(request: APIRequestContext) {
  for (const a of AGENTS) {
    const base = {
      session_id: a.session,
      cwd: a.cwd,
      ...(a.session === TALKER ? { transcript_path: transcript } : {}),
    };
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

async function open(page: Page, query = '') {
  // The first-visit welcome is seen already, so it never sits over a screenshot.
  await page.addInitScript(() => {
    try {
      localStorage.setItem('claude-room.welcomed', '1');
      localStorage.setItem('claude-room.theme', 'day');
    } catch {
      // no storage: the welcome would show, the spec then fails loudly
    }
  });
  await page.goto(`${BASE}/?test${query}`);
  await expect(page.locator('#status')).toHaveText('live');
}

async function clickWorld(page: Page, x: number, y: number) {
  const cam = await camera(page);
  const box = await page.locator('#canvas canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.click(box.x + cam.x + x * cam.scale, box.y + cam.y + y * cam.scale);
}

async function settled(page: Page, id: string): Promise<CharView> {
  await expect
    .poll(async () => (await chars(page)).some((c) => c.id === id && !c.walking), {
      timeout: 30_000,
    })
    .toBe(true);
  const me = (await chars(page)).find((c) => c.id === id && !c.walking);
  if (!me) throw new Error(`${id} never stood still`);
  return me;
}

const shot = (page: Page, name: string) => page.screenshot({ path: join(OUT, `${name}.png`) });

async function fromMenu(page: Page, name: string) {
  await page.locator('#items-toggle').click();
  await page.locator('#items-menu').getByRole('button', { name }).click();
  await expect(page.locator('.item-view .desk-title')).toHaveText(name);
  await page.waitForTimeout(600);
}

test('README screenshots of the newer features', async ({ page, request }) => {
  await open(page);
  await feed(request);
  for (const a of AGENTS) await settled(page, a.session);
  await page.waitForTimeout(2500);
  await shot(page, 'office-live');

  // An item card: the whiteboard with the talking agent's tasks.
  await fromMenu(page, 'Whiteboard');
  await shot(page, 'item-card');
  await page.keyboard.press('Escape');

  // The GitHub rack with the fake source.
  await fromMenu(page, 'GitHub rack');
  await shot(page, 'github');
  await page.keyboard.press('Escape');

  // The conversation drawer with a formatted reply and the message box.
  const me = await settled(page, TALKER);
  await clickWorld(page, me.x, me.y - 14);
  await page.locator('.monitor-talk').click();
  await expect(page.locator('.conv')).toContainText('Why totals drift');
  await page.locator('.conv-input').fill('Also add a test for a 100% discount, please.');
  await page.waitForTimeout(800);
  await shot(page, 'conversation');
  // Keys do nothing while the message box has focus: leave it first.
  await page.locator('.conv-input').fill('');
  await page.locator('#items-toggle').focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('.conv')).toBeHidden();
  await page.keyboard.press('Escape');

  // The command palette, filtered to a few letters.
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox', { name: 'Command palette' }).fill('shop');
  await page.waitForTimeout(500);
  await shot(page, 'palette');
  await page.keyboard.press('Escape');

  // Dark page theme with the Neon night office colours.
  await page.locator('#settings-toggle').click();
  await page.locator('#look-page').selectOption('dark');
  await page.locator('#look-mood').selectOption('neon');
  // The settings panel stays open: it shows both choices, in the dark page theme.
  await page.waitForTimeout(1000);
  await shot(page, 'theme-dark');
  await page.locator('#settings-close').click();
});
