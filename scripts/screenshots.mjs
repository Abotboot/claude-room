// Regenerates the README screenshots in docs/screenshots/ (the ?demo office, stats and replay).
// `pnpm screenshots` then runs scripts/shots (the newer features) and the PNG optimiser.
//
//   pnpm build && pnpm screenshots
//
// Starts its own server on port 4801 with throwaway CLAUDE_ROOM_HOME / CLAUDE_CONFIG_DIR
// folders (your real ~/.claude and ~/.claude-room are never read or touched), drives the
// ?demo office with Playwright and saves PNGs. Port 4777 (your live office) is left alone.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

// SHOTS_PORT picks another spare port when 4801 is taken (never 4777, your live office).
const PORT = Number(process.env.SHOTS_PORT ?? 4801);
const BASE = `http://localhost:${PORT}`;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'docs', 'screenshots');
const VIEWPORT = { width: 1440, height: 810 };
const say = (line) => process.stdout.write(`${line}\n`);

function startServer(home) {
  const child = spawn(
    process.execPath,
    [join(ROOT, 'dist', 'cli.js'), 'start', '--no-open', '--yes', '--port', String(PORT)],
    {
      // cwd = the temp home, so the project-level settings check never looks at this repo.
      cwd: home,
      env: {
        ...process.env,
        CLAUDE_ROOM_HOME: join(home, '.claude-room'),
        CLAUDE_CONFIG_DIR: join(home, '.claude'),
        CLAUDE_ROOM_PORT: String(PORT),
        NO_COLOR: '1',
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    },
  );
  return child;
}

async function waitForHealth(timeoutMs = 15_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const res = await globalThis.fetch(`http://127.0.0.1:${PORT}/health`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await sleep(200);
  }
  throw new Error(`server on ${PORT} did not come up`);
}

/**
 * Page coordinates of a standing-still character, using the same fit as web/src/main.ts.
 * `want` is a plain descriptor: `{ id, pose }` to pick one agent, or `{}` for any main agent.
 */
async function charPoint(page, want) {
  return page.evaluate(({ id, pose }) => {
    const c = globalThis.__claudeRoom
      .chars()
      .find(
        (ch) =>
          !ch.walking &&
          (id ? ch.id === id : !ch.id.endsWith('-r')) &&
          (pose ? ch.pose === pose : true),
      );
    if (!c) return null;
    const canvas = globalThis.document.querySelector('#canvas canvas');
    const r = canvas.getBoundingClientRect();
    const raw = Math.min(r.width / 1080, r.height / 810);
    const scale = raw >= 1 ? Math.floor(raw * 2) / 2 : raw;
    const ox = Math.round((r.width - 1080 * scale) / 2);
    const oy = Math.round((r.height - 810 * scale) / 2);
    // Sprite anchor is at the feet; click the body.
    return { x: r.left + ox + c.x * scale, y: r.top + oy + (c.y - 20) * scale };
  }, want);
}

async function demoPage(browser, query = '', viewport = VIEWPORT) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  await page.goto(`${BASE}/?demo&test${query}`);
  // Kiosk hides the sidebar, so wait for the scene's test hook instead of the status text.
  await page.waitForFunction(() => globalThis.__claudeRoom?.chars().length > 0);
  return page;
}

/** Lighting lives in the settings panel: open it, pick the time of day, close it again. */
async function lighting(page, theme) {
  await page.locator('#settings-toggle').click();
  await page.locator(`#settings button[data-theme="${theme}"]`).click();
  await page.locator('#settings-close').click();
}

const shot = (page, name) => page.screenshot({ path: join(OUT, `${name}.png`) });

async function capture(browser) {
  // 1. The office with someone waiting at the boss desk.
  const page = await demoPage(browser);
  await page.locator('#queue-box').waitFor({ state: 'visible', timeout: 45_000 });
  await page.waitForTimeout(2500);
  await shot(page, 'office');
  say('  office.png');

  // 2. Night, morning and day lighting.
  for (const theme of ['night', 'morning', 'day']) {
    await lighting(page, theme);
    await page.waitForTimeout(800);
    await shot(page, theme);
    say(`  ${theme}.png`);
  }
  await lighting(page, 'evening');

  // 3. Privacy mode.
  await page.keyboard.press('p');
  await page.waitForTimeout(600);
  await shot(page, 'privacy');
  await page.keyboard.press('p');
  say('  privacy.png');

  // 4. Monitor zoom: click the first demo agent while it types at its desk (it edits code).
  let point = null;
  for (let i = 0; i < 40 && !point; i++) {
    point = await charPoint(page, { id: 'demo-0', pose: 'sit-type' });
    if (!point) await page.waitForTimeout(500);
  }
  point ??= await charPoint(page, {});
  if (point) {
    await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(2500);
    await shot(page, 'monitor');
    await page.keyboard.press('Escape');
    say('  monitor.png');
  } else say('  (skipped monitor.png: everyone was walking)');

  // 5. Desk zoom: click the monitor of a seated agent's desk (left of the chair).
  let desk = null;
  for (let i = 0; i < 40 && !desk; i++) {
    desk = await page.evaluate(() => {
      const h = globalThis.__claudeRoom;
      const c = h.chars().find((x) => x.seated && !x.walking);
      return c ? { cam: h.camera(), x: c.x - 70, y: c.y + 4 } : null;
    });
    if (!desk) await page.waitForTimeout(500);
  }
  if (desk) {
    const box = await page.locator('#canvas canvas').boundingBox();
    await page.mouse.click(
      box.x + desk.cam.x + desk.x * desk.cam.scale,
      box.y + desk.cam.y + desk.y * desk.cam.scale,
    );
    await page.waitForTimeout(1500);
    await shot(page, 'desk-zoom');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);
    say('  desk-zoom.png');
  } else say('  (skipped desk-zoom.png: nobody was seated)');

  // 6. Character editor (the last part of the settings panel).
  await page.locator('#settings-toggle').click();
  await page.locator('[data-section="settings-sec-characters"]').click();
  await page.waitForTimeout(500);
  await shot(page, 'characters');
  say('  characters.png');
  await page.close();

  // 7. Daylight with autumn and the visitors (cat, pigeon, window cleaner).
  const visit = await demoPage(browser, '&visitors');
  await lighting(visit, 'day');
  await visit.waitForTimeout(14_000);
  await shot(visit, 'visitors');
  await visit.close();
  say('  visitors.png');

  // 8. Kiosk mode.
  const kiosk = await demoPage(browser, '&kiosk=1');
  await kiosk.waitForTimeout(9000);
  await shot(kiosk, 'kiosk');
  await kiosk.close();
  say('  kiosk.png');

  // 9. Phone layout preview.
  const phone = await demoPage(browser, '&phone=1', { width: 390, height: 844 });
  await phone.waitForTimeout(9000);
  await shot(phone, 'phone');
  await phone.close();
  say('  phone.png');
}

/** A short, made-up working session sent as real hook events, for the stats wall and replay. */
const CWD = '/work/shop-api';
const SESSION = 'shots-1';
const pre = (tool_name, tool_input) => ({ hook_event_name: 'PreToolUse', tool_name, tool_input });
const post = (tool_name, tool_input) => ({
  ...pre(tool_name, tool_input),
  hook_event_name: 'PostToolUse',
});
const SCRIPT = [
  { hook_event_name: 'SessionStart' },
  { hook_event_name: 'UserPromptSubmit' },
  pre('Read', { file_path: `${CWD}/src/cart/cart.service.ts` }),
  pre('Edit', { file_path: `${CWD}/src/cart/cart.service.ts`, old_string: 'a', new_string: 'b' }),
  post('Edit', { file_path: `${CWD}/src/cart/cart.service.ts` }),
  pre('Edit', {
    file_path: `${CWD}/src/cart/cart.controller.ts`,
    old_string: 'a',
    new_string: 'b',
  }),
  post('Edit', { file_path: `${CWD}/src/cart/cart.controller.ts` }),
  pre('Bash', { command: 'npm test' }),
  { ...post('Bash', { command: 'npm test' }), tool_response: { exitCode: 0 } },
  { hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'npm i zod' } },
  post('Bash', { command: 'npm i zod' }),
  pre('Write', { file_path: `${CWD}/src/cart/cart.spec.ts`, content: 'it()' }),
  post('Write', { file_path: `${CWD}/src/cart/cart.spec.ts` }),
  pre('Bash', { command: 'git commit -m "feat: cart totals"' }),
  post('Bash', { command: 'git commit -m "feat: cart totals"' }),
  { hook_event_name: 'Stop' },
];

async function sendSession() {
  for (const body of SCRIPT) {
    await globalThis.fetch(`http://127.0.0.1:${PORT}/event`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ session_id: SESSION, cwd: CWD, ...body }),
    });
    await sleep(400);
  }
}

async function captureLive(browser) {
  await sendSession();
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  // The first-visit welcome is seen already, so it never sits over the stats or the replay.
  await page.addInitScript(() => {
    try {
      globalThis.localStorage.setItem('claude-room.welcomed', '1');
    } catch {
      // no storage: the welcome shows over the shots, which is easy to spot
    }
  });
  await page.goto(`${BASE}/`);
  await page.locator('#status').filter({ hasText: 'live' }).waitFor();
  await page.waitForTimeout(4000);

  // 10. Day stats wall from the server's event history, then its achievements.
  await page.locator('#stats-toggle').click();
  await page.waitForTimeout(1200);
  await shot(page, 'stats');
  say('  stats.png');
  await page.locator('.badges').scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.locator('.stats').screenshot({ path: join(OUT, 'achievements.png') });
  await page.keyboard.press('Escape');
  say('  achievements.png');

  // 11. Replay timeline, scrubbed to the boss visit.
  await page.goto(`${BASE}/?replay`);
  await page.locator('#replay').waitFor({ state: 'visible' });
  await page.waitForTimeout(1500);
  await page.locator('#replay-scrub').fill('620');
  await page.waitForTimeout(3000);
  await shot(page, 'replay');
  say('  replay.png');
  await page.close();
}

async function main() {
  const home = mkdtempSync(join(tmpdir(), 'claude-room-shots-'));
  mkdirSync(OUT, { recursive: true });
  const server = startServer(home);
  let browser;
  try {
    await waitForHealth();
    browser = await chromium.launch();
    say(`Saving screenshots to ${OUT}`);
    await capture(browser);
    await captureLive(browser);
  } finally {
    await browser?.close();
    server.kill('SIGTERM');
    rmSync(home, { recursive: true, force: true });
  }
}

main().catch((err) => {
  process.stderr.write(`screenshots failed: ${err.message}\n`);
  process.exitCode = 1;
});
