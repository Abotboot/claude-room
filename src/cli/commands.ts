import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { request } from 'node:http';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { startServer, DEFAULT_PORT } from '../server/server';
import { newAccessToken } from '../server/lan-gate';
import { openEventStore } from '../server/store/open';
import type { EventStore } from '../server/store/types';
import { lanBanner, listenHost, phoneUrl, pickLanAddress } from './lan';
import { addHooks, buildCommand, hasHooks, HOOK_EVENTS, removeHooks } from './hooks-config';
import { pluginEnabled } from './plugin';
import {
  configPath,
  emitterPath,
  globalSettingsPath,
  projectSettingsPath,
  projectsDir,
  roomDir,
} from './paths';
import { readSettings, writeSettingsWithBackup } from './settings-file';
import { bold, confirm, dim, green, openBrowser, orange, red } from './ui';

export interface Flags {
  yes: boolean;
  project: boolean;
  open: boolean;
  port: number;
  /** Phone view on the same Wi-Fi. Off unless --lan is given. */
  lan: boolean;
}

const here = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));
const settingsPath = (f: Flags) => (f.project ? projectSettingsPath() : globalSettingsPath());
const ownCommand = () => buildCommand(emitterPath());

/** Copy the bundled emitter to a stable place so hooks survive npx cache cleanups. */
export function ensureEmitter(): string {
  // dist/cli.js → dist/emit.mjs when published; src/cli → dist/emit.mjs when running from source.
  const src = [here('./emit.mjs'), here('../../dist/emit.mjs')].find((p) => existsSync(p));
  if (!src) throw new Error('Bundled hook emitter is missing. Run "pnpm build".');
  mkdirSync(roomDir(), { recursive: true });
  copyFileSync(src, emitterPath());
  return emitterPath();
}

export async function install(f: Flags): Promise<boolean> {
  const file = settingsPath(f);
  const command = buildCommand(ensureEmitter());
  const { settings } = readSettings(file);
  const { settings: next, added } = addHooks(settings, command);
  if (added.length === 0 && hasHooks(settings, command)) {
    console.log(green('✓ Hooks already installed in ') + file);
    if (JSON.stringify(next) !== JSON.stringify(settings)) writeSettingsWithBackup(file, next);
    return true;
  }
  console.log(`\nClaude Room will add one small hook to ${bold(file)}:`);
  console.log(dim(`  events:  ${added.join(', ')}`));
  console.log(dim(`  command: ${command}`));
  console.log(dim('  Your existing hooks stay exactly as they are. A backup is made first.\n'));
  if (!(await confirm('Install hooks?', f.yes))) {
    console.log(orange('Skipped. Run "npx claude-room install" any time.'));
    return false;
  }
  const backup = writeSettingsWithBackup(file, next);
  console.log(green('✓ Hooks installed.') + (backup ? dim(` Backup: ${backup}`) : ''));
  console.log(dim('  Already-running Claude sessions pick them up after a restart.'));
  return true;
}

export async function uninstall(f: Flags): Promise<void> {
  const file = settingsPath(f);
  const { exists, settings } = readSettings(file);
  const { settings: next, removed } = removeHooks(settings, ownCommand());
  if (!exists || removed === 0) {
    console.log(`No Claude Room hooks found in ${file}`);
    return;
  }
  const backup = writeSettingsWithBackup(file, next);
  console.log(green(`✓ Removed ${removed} Claude Room hook entries.`) + dim(` Backup: ${backup}`));
  console.log(dim(`  You can also delete ${roomDir()} if you like.`));
}

const health = (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path: '/health',
        timeout: 800,
        headers: { host: `127.0.0.1:${port}` },
      },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve(body.includes('"claude-room"')));
      },
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
    req.end();
  });

/** History is optional: if the store cannot open, the live office still runs. */
function openStoreSafely(): EventStore | null {
  try {
    return openEventStore();
  } catch (err) {
    console.log(dim(`  Replay history is off: ${(err as Error).message}`));
    return null;
  }
}

export async function start(f: Flags, version: string): Promise<void> {
  ensureEmitter();
  const global = readSettings(globalSettingsPath()).settings;
  const installed =
    pluginEnabled(global) ||
    hasHooks(global, ownCommand()) ||
    hasHooks(readSettings(projectSettingsPath()).settings, ownCommand());
  if (!installed) await install(f);

  const url = `http://localhost:${f.port}`;
  // 0.0.0.0 can bind next to an office already on 127.0.0.1:port, so ask first.
  if (f.lan && (await health(f.port))) return alreadyRunning(f, url);
  const store = openStoreSafely();
  const token = f.lan ? newAccessToken() : null;
  try {
    const server = await startServer({
      host: listenHost(f.lan),
      lan: token ? { token } : null,
      port: f.port,
      webDir: here('./web'),
      version,
      transcripts: { root: projectsDir() },
      store,
      configFile: configPath(),
    });
    console.log(`\n  ${bold('Claude Room')} is open at ${green(url)}`);
    console.log(
      dim('  Start or keep using Claude Code; your agents will walk in. Ctrl+C to stop.\n'),
    );
    if (token) printLanBanner(f.port, token);
    if (f.open) openBrowser(url);
    const stop = () =>
      void server.close().then(() => {
        store?.close();
        process.exit(0);
      });
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  } catch (err) {
    store?.close();
    if ((err as NodeJS.ErrnoException).code === 'EADDRINUSE' && (await health(f.port)))
      return alreadyRunning(f, url);
    if ((err as NodeJS.ErrnoException).code === 'EADDRINUSE') {
      throw new Error(
        `Port ${f.port} is busy. Try: npx claude-room --port 4778 (and set CLAUDE_ROOM_PORT=4778)`,
        { cause: err },
      );
    }
    throw err;
  }
}

function alreadyRunning(f: Flags, url: string): void {
  console.log(`Claude Room is already running at ${green(url)}`);
  if (f.lan) console.log(orange('  Stop it first to start again with the phone view (--lan).'));
  if (f.open) openBrowser(url);
}

function printLanBanner(port: number, token: string): void {
  const ip = pickLanAddress(networkInterfaces());
  const ansi = process.stdout.isTTY === true && !process.env.NO_COLOR;
  console.log(lanBanner(ip ? phoneUrl(ip, port, token) : null, { ansi }).join('\n') + '\n');
}

export async function doctor(f: Flags): Promise<void> {
  const ok = (good: boolean, text: string, fix = '') =>
    console.log(`${good ? green('✓') : red('✗')} ${text}${!good && fix ? dim(`  → ${fix}`) : ''}`);
  const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
  ok(
    major > 18 || (major === 18 && minor >= 18),
    `Node ${process.versions.node}`,
    'Install Node 18.18+',
  );
  let globalOk = false;
  let pluginOk = false;
  try {
    const global = readSettings(globalSettingsPath()).settings;
    globalOk = hasHooks(global, ownCommand());
    pluginOk = pluginEnabled(global);
  } catch (err) {
    ok(false, (err as Error).message);
  }
  const projectOk = hasHooks(readSettings(projectSettingsPath()).settings, ownCommand());
  if (globalOk || projectOk || !pluginOk)
    ok(
      existsSync(emitterPath()),
      `Hook emitter at ${emitterPath()}`,
      'Run: npx claude-room install',
    );
  const where = globalOk ? 'global' : pluginOk ? 'plugin' : projectOk ? 'this project' : 'none';
  ok(
    globalOk || pluginOk || projectOk,
    `Hooks installed (${where})`,
    'Run: npx claude-room install',
  );
  if (globalOk && pluginOk)
    ok(false, 'Hooks installed twice (settings and plugin)', 'Run: npx claude-room uninstall');
  ok(await health(f.port), `Server reachable on port ${f.port}`, 'Run: npx claude-room');
  console.log(dim(`\nEvents watched: ${HOOK_EVENTS.join(', ')}`));
}

export { DEFAULT_PORT };
