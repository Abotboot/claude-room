// Long-run soak: does the office (server and page) keep a flat memory curve for hours?
//
//   pnpm build && node scripts/soak.mjs [--minutes 20] [--port 4807] [--dir <folder>]
//
// Starts its own throwaway office (CLAUDE_ROOM_HOME / CLAUDE_CONFIG_DIR under --dir, a fresh
// temp folder by default; your real ~/.claude and ~/.claude-room are never read or touched),
// opens the page in headless Chromium and feeds it realistic hook events: many sessions start
// and end, run tools, send helpers out and back. Approvals and messages stay off.
// Every minute it prints server RSS, the page's JS heap (after a forced GC), DOM nodes, event
// listeners and display objects on the stage. Not run in CI.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const MINUTES = Number(arg('minutes', '20'));
const PORT = Number(arg('port', '4807'));
const SAMPLE_MS = Number(arg('sample-ms', '60000'));
if (PORT === 4777) throw new Error('4777 is the live office: pick another port');
const OWN_DIR = !arg('dir');
const DIR = arg('dir', mkdtempSync(join(tmpdir(), 'claude-room-soak-')));
const BASE = `http://127.0.0.1:${PORT}`;
const say = (line) => process.stdout.write(`${line}\n`);

const TOOLS = [
  ['Read', { file_path: '/work/app/src/index.ts' }],
  ['Edit', { file_path: '/work/app/src/a.ts', old_string: 'a', new_string: 'b' }],
  ['Bash', { command: 'pnpm test' }],
  ['Grep', { pattern: 'TODO', path: '/work/app' }],
  ['Write', { file_path: '/work/app/notes.md', content: 'hello' }],
  ['WebSearch', { query: 'pixijs ticker' }],
  ['TodoWrite', { todos: [{ content: 'ship it', status: 'in_progress', activeForm: 'Shipping' }] }],
];
const PROJECTS = ['/work/shop', '/work/api', '/work/site', '/work/infra'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

async function post(body) {
  try {
    await globalThis.fetch(`${BASE}/event`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    // The office is busy or restarting: the next event tries again.
  }
}

/** One session from start to end: prompts, tools, a helper now and then. */
async function session(n, stopAt) {
  const base = { session_id: `soak-${n}`, cwd: pick(PROJECTS) };
  const send = (data) => post({ ...base, ...data });
  await send({ hook_event_name: 'SessionStart' });
  const turns = 1 + Math.floor(Math.random() * 3);
  for (let t = 0; t < turns && Date.now() < stopAt; t++) {
    await send({ hook_event_name: 'UserPromptSubmit', prompt: `task ${n}.${t}` });
    const helper = Math.random() < 0.4 ? `jr-${n}-${t}` : null;
    if (helper)
      await send({ hook_event_name: 'SubagentStart', agent_id: helper, agent_type: 'Explore' });
    const calls = 3 + Math.floor(Math.random() * 12);
    for (let c = 0; c < calls && Date.now() < stopAt; c++) {
      const [tool_name, tool_input] = pick(TOOLS);
      const who = helper && Math.random() < 0.5 ? { agent_id: helper, agent_type: 'Explore' } : {};
      const call = { tool_name, tool_input, tool_use_id: `t-${n}-${t}-${c}`, ...who };
      await send({ hook_event_name: 'PreToolUse', ...call });
      await sleep(300 + Math.random() * 1500);
      const failed = Math.random() < 0.08;
      await send({ hook_event_name: failed ? 'PostToolUseFailure' : 'PostToolUse', ...call });
    }
    if (helper) await send({ hook_event_name: 'SubagentStop', agent_id: helper });
    await send({ hook_event_name: 'Stop' });
    await sleep(1000 + Math.random() * 4000);
  }
  await send({ hook_event_name: 'SessionEnd' });
}

/** Keeps 4-10 sessions running at once until stopAt. */
async function traffic(stopAt) {
  let n = 0;
  const running = new Set();
  while (Date.now() < stopAt) {
    while (running.size < 4 + Math.floor(Math.random() * 7)) {
      const p = session(n++, stopAt).finally(() => running.delete(p));
      running.add(p);
    }
    await sleep(500);
  }
  await Promise.all(running);
  return n;
}

function startOffice() {
  return spawn(
    process.execPath,
    [join(ROOT, 'dist', 'cli.js'), 'start', '--no-open', '--yes', '--port', String(PORT)],
    {
      cwd: DIR,
      env: {
        ...process.env,
        CLAUDE_ROOM_HOME: join(DIR, 'room'),
        CLAUDE_CONFIG_DIR: join(DIR, 'claude'),
        CLAUDE_ROOM_PORT: String(PORT),
        NO_COLOR: '1',
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    },
  );
}

async function waitForHealth() {
  for (let i = 0; i < 75; i++) {
    try {
      if ((await globalThis.fetch(`${BASE}/health`)).ok) return;
    } catch {
      // not up yet
    }
    await sleep(200);
  }
  throw new Error(`the soak office on ${PORT} did not come up`);
}

const rssMb = (pid) =>
  Number(
    execFileSync('ps', ['-o', 'rss=', '-p', String(pid)])
      .toString()
      .trim(),
  ) / 1024;

async function sample(cdp, page, pid, minute) {
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  const scene = await page.evaluate(() => ({
    nodes: globalThis.__claudeRoom.sceneSize(),
    chars: globalThis.__claudeRoom.chars().length,
  }));
  return {
    minute,
    serverRssMb: Math.round(rssMb(pid) * 10) / 10,
    heapMb: Math.round((m.JSHeapUsedSize / 1048576) * 10) / 10,
    domNodes: m.Nodes,
    listeners: m.JSEventListeners,
    stage: scene.nodes,
    chars: scene.chars,
  };
}

function report(rows) {
  say('\nminute  serverRSS(MB)  pageHeap(MB)  DOM  listeners  stage  chars');
  for (const r of rows) {
    say(
      [r.minute, r.serverRssMb, r.heapMb, r.domNodes, r.listeners, r.stage, r.chars]
        .map((v) => String(v).padStart(6))
        .join('  '),
    );
  }
  // Leveled off: the last third of the run is no higher than the middle third (+15%).
  const third = Math.max(1, Math.floor(rows.length / 3));
  const avg = (list, key) => list.reduce((s, r) => s + r[key], 0) / list.length;
  const mid = rows.slice(third, 2 * third);
  const end = rows.slice(-third);
  for (const key of ['serverRssMb', 'heapMb', 'domNodes', 'listeners']) {
    if (mid.length === 0) break;
    const grow = avg(end, key) / Math.max(1, avg(mid, key)) - 1;
    say(
      `${key.padEnd(12)} ${grow > 0.15 ? 'STILL GROWING' : 'flat'} (${(grow * 100).toFixed(1)}%)`,
    );
  }
}

async function main() {
  const office = startOffice();
  let browser = null;
  try {
    await waitForHealth();
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
    await page.goto(`${BASE}/?test`);
    await page.waitForFunction(() => globalThis.__claudeRoom?.sceneSize);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const stopAt = Date.now() + MINUTES * 60_000;
    const sessions = traffic(stopAt);
    const rows = [];
    const started = Date.now();
    const elapsed = () => Math.round((Date.now() - started) / 6000) / 10;
    while (Date.now() < stopAt) {
      const row = await sample(cdp, page, office.pid, elapsed());
      rows.push(row);
      say(JSON.stringify(row));
      await sleep(Math.min(SAMPLE_MS, Math.max(0, stopAt - Date.now())));
    }
    say(`\n${await sessions} sessions in ${MINUTES} minutes`);
    rows.push(await sample(cdp, page, office.pid, elapsed()));
    report(rows);
  } finally {
    await browser?.close();
    office.kill('SIGTERM');
    if (OWN_DIR) rmSync(DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  process.stderr.write(`soak failed: ${err.message}\n`);
  process.exitCode = 1;
});
