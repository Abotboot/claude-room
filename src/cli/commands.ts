import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { request } from 'node:http';
import { fileURLToPath } from 'node:url';
import { startServer, DEFAULT_PORT } from '../server/server';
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
import {
  auditLogPath,
  emitterPath,
  globalSettingsPath,
  permissionHookPath,
  projectSettingsPath,
  roomDir,
} from './paths';
import { readSettings, writeSettingsWithBackup } from './settings-file';
import { bold, confirm, dim, green, openBrowser, orange, red } from './ui';

export interface Flags {
  yes: boolean;
  project: boolean;
  open: boolean;
  port: number;
  /** --approve-from-screen turns it on, --no-approve-from-screen off; null leaves it alone. */
  approve: boolean | null;
}

const here = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));
const settingsPath = (f: Flags) => (f.project ? projectSettingsPath() : globalSettingsPath());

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

export async function install(f: Flags): Promise<boolean> {
  const file = settingsPath(f);
  const command = buildCommand(ensureEmitter());
  const { settings } = readSettings(file);
  const { settings: next, added } = addHooks(settings, command);
  if (added.length === 0 && hasHooks(settings)) {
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
    const { settings: next, removed } = removeApproveHook(settings);
    if (removed === 0) {
      console.log(green('✓ Approve from the screen is already off.'));
      return true;
    }
    const backup = writeSettingsWithBackup(file, next);
    console.log(
      green('✓ Approve from the screen is off.') + (backup ? dim(` Backup: ${backup}`) : ''),
    );
    return true;
  }
  const command = buildCommand(ensurePermissionHook());
  const { settings: next, added } = addApproveHook(settings, command);
  if (!added && hasApproveHook(settings)) {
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

export async function uninstall(f: Flags): Promise<void> {
  const file = settingsPath(f);
  const { exists, settings } = readSettings(file);
  const { settings: next, removed } = removeHooks(settings);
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

export async function start(f: Flags, version: string): Promise<void> {
  ensureEmitter();
  const installed =
    hasHooks(readSettings(globalSettingsPath()).settings) ||
    hasHooks(readSettings(projectSettingsPath()).settings);
  if (!installed) await install(f);

  const url = `http://localhost:${f.port}`;
  try {
    const server = await startServer({
      port: f.port,
      webDir: here('./web'),
      version,
      auditFile: auditLogPath(),
    });
    console.log(`\n  ${bold('Claude Room')} is open at ${green(url)}`);
    console.log(
      dim('  Start or keep using Claude Code; your agents will walk in. Ctrl+C to stop.\n'),
    );
    if (f.open) openBrowser(url);
    const stop = () => void server.close().then(() => process.exit(0));
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EADDRINUSE' && (await health(f.port))) {
      console.log(`Claude Room is already running at ${green(url)}`);
      if (f.open) openBrowser(url);
      return;
    }
    if ((err as NodeJS.ErrnoException).code === 'EADDRINUSE') {
      throw new Error(
        `Port ${f.port} is busy. Try: npx claude-room --port 4778 (and set CLAUDE_ROOM_PORT=4778)`,
        { cause: err },
      );
    }
    throw err;
  }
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
  ok(existsSync(emitterPath()), `Hook emitter at ${emitterPath()}`, 'Run: npx claude-room install');
  let globalOk = false;
  try {
    globalOk = hasHooks(readSettings(globalSettingsPath()).settings);
  } catch (err) {
    ok(false, (err as Error).message);
  }
  const projectOk = hasHooks(readSettings(projectSettingsPath()).settings);
  ok(
    globalOk || projectOk,
    `Hooks installed (${globalOk ? 'global' : projectOk ? 'this project' : 'none'})`,
    'Run: npx claude-room install',
  );
  const approveOn =
    hasApproveHook(readSettings(globalSettingsPath()).settings) ||
    hasApproveHook(readSettings(projectSettingsPath()).settings);
  console.log(
    `${dim('·')} Approve from the screen: ${approveOn ? orange('on') : 'off'}` +
      (approveOn ? dim(` (audit log: ${auditLogPath()})`) : ''),
  );
  ok(await health(f.port), `Server reachable on port ${f.port}`, 'Run: npx claude-room');
  console.log(dim(`\nEvents watched: ${HOOK_EVENTS.join(', ')}`));
}

export { DEFAULT_PORT };
