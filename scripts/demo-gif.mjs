// Records the README demo GIF (docs/demo.gif) from the ?demo office.
//
//   pnpm build && pnpm demo-gif        (needs ffmpeg on PATH)
//
// Like scripts/screenshots.mjs it starts its own server on a spare port with throwaway
// CLAUDE_ROOM_HOME / CLAUDE_CONFIG_DIR folders, so your real ~/.claude, ~/.claude-room
// and the live office on port 4777 are never touched.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

// SHOTS_PORT picks another spare port when 4802 is taken (never 4777, your live office).
const PORT = Number(process.env.SHOTS_PORT ?? 4802);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'docs', 'demo.gif');
const VIEWPORT = { width: 1440, height: 810 };
const RECORD_MS = 14_000;
const SKIP_S = 2; // page load and first walk-in
const GIF = { fps: 10, width: 800 };

function startServer(home) {
  return spawn(
    process.execPath,
    [join(ROOT, 'dist', 'cli.js'), 'start', '--no-open', '--yes', '--port', String(PORT)],
    {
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
}

async function waitForHealth(timeoutMs = 15_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      if ((await globalThis.fetch(`http://127.0.0.1:${PORT}/health`)).ok) return;
    } catch {
      // not up yet
    }
    await sleep(200);
  }
  throw new Error(`server on ${PORT} did not come up`);
}

async function record(browser, dir) {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    recordVideo: { dir, size: VIEWPORT },
  });
  // Daylight and the visitors show the office at its liveliest, whatever the time of day.
  await context.addInitScript(() => {
    try {
      globalThis.localStorage.setItem('claude-room.theme', 'day');
    } catch {
      // no storage: Auto lighting is fine too
    }
  });
  const page = await context.newPage();
  await page.goto(`http://localhost:${PORT}/?demo&test&visitors`);
  await page.waitForFunction(() => globalThis.__claudeRoom?.chars().length > 0);
  await sleep(RECORD_MS);
  await context.close(); // flushes the video file
  const webm = readdirSync(dir).find((f) => f.endsWith('.webm'));
  if (!webm) throw new Error('no video was recorded');
  return join(dir, webm);
}

function toGif(webm) {
  const filters =
    `fps=${GIF.fps},scale=${GIF.width}:-1:flags=lanczos,split[a][b];` +
    `[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`;
  const run = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-ss',
      String(SKIP_S),
      '-i',
      webm,
      '-filter_complex',
      filters,
      OUT,
    ],
    { stdio: 'inherit' },
  );
  if (run.error) throw new Error(`ffmpeg not found: ${run.error.message}`);
  if (run.status !== 0) throw new Error(`ffmpeg exited with ${run.status}`);
}

async function main() {
  const home = mkdtempSync(join(tmpdir(), 'claude-room-gif-'));
  const server = startServer(home);
  let browser;
  try {
    await waitForHealth();
    browser = await chromium.launch();
    toGif(await record(browser, join(home, 'video')));
    const mb = (statSync(OUT).size / 1_048_576).toFixed(1);
    process.stdout.write(`Saved ${OUT} (${mb} MB)\n`);
  } finally {
    await browser?.close();
    server.kill('SIGTERM');
    rmSync(home, { recursive: true, force: true });
  }
}

main().catch((err) => {
  process.stderr.write(`demo-gif failed: ${err.message}\n`);
  process.exitCode = 1;
});
