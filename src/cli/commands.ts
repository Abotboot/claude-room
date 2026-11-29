import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { startServer, DEFAULT_PORT } from '../server/server';
import { newAccessToken } from '../server/lan-gate';
import { openEventStore, RETENTION_MS } from '../server/store/open';
import type { EventStore } from '../server/store/types';
import { newServerSecret } from '../server/hook-auth';
import { approvalWaitMs } from './approval-wait';
import { publishServerInfo, removeServerInfo } from './server-info';
import { lanBanner, listenHost, phoneUrl, pickLanAddress } from './lan';
import {
  addApproveHook,
  addHooks,
  buildCommand,
  hasApproveHook,
  hasHooks,
  HOOK_EVENTS,
  removeApproveHook,
  removeHooks,
} from './hooks-config';
import { pluginEnabled } from './plugin';
import {
  auditLogPath,
  configPath,
  emitterPath,
  globalSettingsPath,
  messageHookPath,
  messageLogPath,
  permissionHookPath,
  projectSettingsPath,
  projectsDir,
  roomDir,
} from './paths';
import { readSettings, writeSettingsWithBackup } from './settings-file';
import {
  messagesOn,
  ownMessageCommand,
  removeMessageScriptIfUnused,
  setMessagesFromScreen,
} from './messages-cmd';
import { bold, confirm, dim, green, openBrowser, orange, red } from './ui';
import { githubOn } from './github-cmd';
import { createGhSource } from '../server/github/source';
import { execRunner } from '../server/github/runner';

/** How often a running server drops events older than RETENTION_MS. */
const PRUNE_EVERY_MS = 60 * 60_000;

export interface Flags {
  yes: boolean;
  project: boolean;
  open: boolean;
  port: number;
  /** Phone view on the same Wi-Fi. Off unless --lan is given. */
  lan: boolean;
  /** --approve-from-screen turns it on, --no-approve-from-screen off; null leaves it alone. */
  approve: boolean | null;
  /** --messages-from-screen turns it on, --no-messages-from-screen off; null leaves it alone. */
  messages: boolean | null;
  /** --github turns GitHub in the office on, --no-github off; null leaves it alone. */
  github: boolean | null;
}

const here = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));
const settingsPath = (f: Flags) => (f.project ? projectSettingsPath() : globalSettingsPath());
const ownCommand = () => buildCommand(emitterPath());
const ownApproveCommand = () => buildCommand(permissionHookPath());

/** Copy a bundled hook script to a stable place so hooks survive npx cache cleanups. */
function ensureScript(name: string, dest: string): string {
  // dist/cli.js → dist/<name> when published; src/cli → dist/<name> when running from source.
  const src = [here(`./${name}`), here(`../../dist/${name}`)].find((p) => existsSync(p));
  if (!src) throw new Error(`Bundled hook script ${name} is missing. Run "pnpm build".`);
  mkdirSync(roomDir(), { recursive: true });
  copyFileSync(src, dest);
  return dest;
}

export const ensureEmitter = (): string => ensureScript('emit.mjs', emitterPath());
export const ensurePermissionHook = (): string =>
  ensureScript('permission.mjs', permissionHookPath());
export const ensureMessageHook = (): string => ensureScript('message.mjs', messageHookPath());

/** Opt-in: send messages to agents from the page. */
export const setMessages = (f: Flags, on: boolean): Promise<boolean> =>
  setMessagesFromScreen({ file: settingsPath(f), yes: f.yes, ensureScript: ensureMessageHook }, on);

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

/** Opt-in: let Allow / Deny clicks in the room answer Claude's permission prompts. */
export async function setApproveFromScreen(f: Flags, on: boolean): Promise<boolean> {
  const file = settingsPath(f);
  const { settings } = readSettings(file);
  if (!on) {
    const { settings: next, removed } = removeApproveHook(settings, ownApproveCommand());
    if (removed === 0) {
      console.log(green('✓ Approve from the screen is already off.'));
      return true;
    }
    const backup = writeSettingsWithBackup(file, next);
    console.log(
      green('✓ Approve from the screen is off.') + (backup ? dim(` Backup: ${backup}`) : ''),
    );
    removeApproveScriptIfUnused();
    return true;
  }
  const command = buildCommand(ensurePermissionHook());
  const { settings: next, added, differs } = addApproveHook(settings, command);
  if (differs) return replaceChangedApproveHook(f, file, settings, command);
  if (!added && hasApproveHook(settings, command)) {
    console.log(green('✓ Approve from the screen is already on in ') + file);
    if (next !== settings) writeSettingsWithBackup(file, next);
    return true;
  }
  console.log(`\n${bold('Approve from the screen')} adds Allow / Deny buttons to the boss desk.`);
  console.log(dim(`  hook:    PermissionRequest → ${command}`));
  console.log(
    dim('  It waits up to 55s for your click, then Claude asks in the terminal as usual.'),
  );
  console.log(dim('  Only this machine can answer, with a secret made fresh at every start.'));
  console.log(dim(`  Every click is logged to ${auditLogPath()}\n`));
  if (!(await confirm('Turn on approve from the screen?', f.yes))) {
    console.log(orange('Skipped. Approve from the screen stays off.'));
    return false;
  }
  const backup = writeSettingsWithBackup(file, next);
  console.log(
    green('✓ Approve from the screen is on.') + (backup ? dim(` Backup: ${backup}`) : ''),
  );
  console.log(dim('  Turn it off with: npx claude-room install --no-approve-from-screen'));
  return true;
}

/** Our approve entry was changed by hand: say so, and only replace it with consent. */
async function replaceChangedApproveHook(
  f: Flags,
  file: string,
  settings: unknown,
  command: string,
): Promise<boolean> {
  console.log(
    orange(`The approve-from-screen hook in ${file} was changed by hand`) +
      dim(' (matcher, timeout or extra hooks).'),
  );
  console.log(dim(`  Claude Room would reset it to: PermissionRequest → ${command}`));
  if (!(await confirm('Replace your changed entry?', f.yes))) {
    console.log(orange('Left as it is.'));
    return false;
  }
  const { settings: next } = addApproveHook(settings, command, { replace: true });
  const backup = writeSettingsWithBackup(file, next);
  console.log(
    green('✓ Approve from the screen is on.') + (backup ? dim(` Backup: ${backup}`) : ''),
  );
  return true;
}

/** Deletes permission.mjs once neither the global nor the project settings use it. */
function removeApproveScriptIfUnused(): void {
  const stillUsed = [globalSettingsPath(), projectSettingsPath()].some((p) => {
    try {
      return hasApproveHook(readSettings(p).settings, ownApproveCommand());
    } catch {
      return true;
    }
  });
  if (!stillUsed) rmSync(permissionHookPath(), { force: true });
}

export async function uninstall(f: Flags): Promise<void> {
  const file = settingsPath(f);
  const { exists, settings } = readSettings(file);
  const { settings: next, removed } = removeHooks(
    settings,
    ownCommand(),
    ownApproveCommand(),
    ownMessageCommand(),
  );
  if (!exists || removed === 0) {
    console.log(`No Claude Room hooks found in ${file}`);
    return;
  }
  const backup = writeSettingsWithBackup(file, next);
  removeApproveScriptIfUnused();
  removeMessageScriptIfUnused();
  console.log(green(`✓ Removed ${removed} Claude Room hooks.`) + dim(` Backup: ${backup}`));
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
  // Shared with the permission hook through server.json, written once we really listen.
  const hookSecret = newServerSecret();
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
      auditFile: auditLogPath(),
      approvalTimeoutMs: approvalWaitMs(process.env.CLAUDE_ROOM_APPROVAL_WAIT_MS),
      hookSecret,
      // The hook copy is refreshed at every start, like the emitter, so it never runs old code.
      messages: messagesOn() && refreshMessageHook() ? { logFile: messageLogPath() } : null,
      // Opt-in, off by default: the only network calls besides your browser to localhost.
      github: githubOn() ? { source: createGhSource({ run: execRunner, fetch }) } : null,
    });
    publishHookSecret(server.port, hookSecret);
    console.log(`\n  ${bold('Claude Room')} is open at ${green(url)}`);
    console.log(
      dim('  Start or keep using Claude Code; your agents will walk in. Ctrl+C to stop.\n'),
    );
    if (token) printLanBanner(f.port, token);
    if (f.open) openBrowser(url);
    // A server left running for weeks keeps pruning, not only when it starts.
    const prune = setInterval(() => store?.prune(Date.now() - RETENTION_MS), PRUNE_EVERY_MS);
    prune.unref();
    const stop = () =>
      void server.close().then(() => {
        clearInterval(prune);
        removeServerInfo(hookSecret);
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

/** Keeps the installed message hook in step with this version; false if it cannot. */
function refreshMessageHook(): boolean {
  try {
    ensureMessageHook();
    return true;
  } catch (err) {
    console.log(dim(`  Messages from the screen are off: ${(err as Error).message}`));
    return false;
  }
}

/** Without server.json the hook only falls back to the terminal; the office still runs. */
function publishHookSecret(port: number, secret: string): void {
  try {
    publishServerInfo(port, secret);
  } catch (err) {
    console.log(dim(`  Approve from the screen is off: ${(err as Error).message}`));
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
  const approveOn =
    hasApproveHook(readSettings(globalSettingsPath()).settings, ownApproveCommand()) ||
    hasApproveHook(readSettings(projectSettingsPath()).settings, ownApproveCommand());
  console.log(
    `${dim('·')} Approve from the screen: ${approveOn ? orange('on') : 'off'}` +
      (approveOn ? dim(` (audit log: ${auditLogPath()})`) : ''),
  );
  const messages = messagesOn();
  console.log(
    `${dim('·')} Messages from the screen: ${messages ? orange('on') : 'off'}` +
      (messages ? dim(` (log: ${messageLogPath()})`) : ''),
  );
  const github = githubOn();
  console.log(
    `${dim('·')} GitHub in the office: ${github ? orange('on') : 'off'}` +
      (github ? dim(' (uses your gh login, asks api.github.com every 3 min)') : ''),
  );
  ok(await health(f.port), `Server reachable on port ${f.port}`, 'Run: npx claude-room');
  console.log(dim(`\nEvents watched: ${HOOK_EVENTS.join(', ')}`));
}

export { DEFAULT_PORT };
