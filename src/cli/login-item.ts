/**
 * Opt-in, macOS only: start the office when you log in ("--start-at-login"). A LaunchAgent
 * runs the same private app copy the hook starts (CLAUDE_ROOM_HOME/app/office.mjs), once at
 * login (RunAtLoad), and never restarts it on its own (KeepAlive false).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import pkg from '../../package.json';
import { replacePrivateFile } from '../server/audit';
import { DEFAULT_PORT } from '../server/server';
import { autostartOn, ensureApp, retireApp } from './autostart-cmd';
import { usesDefaultFolders } from './autostart';
import { LOGIN_LABEL, plistNode, plistText } from './login-plist';
import { officeLogPath } from './paths';
import { healthInfo, waitUntilGone, type HealthInfo } from './probe';
import { bold, confirm, dim, green, orange } from './ui';

const NOT_MAC =
  'Start at login is only on macOS for now. The office still starts with your Claude Code sessions.';
/** How long to wait for an office started at login to stop after it is unloaded. */
const STOP_WAIT_MS = 2_000;

const defaultAgentsDir = () => join(homedir(), 'Library', 'LaunchAgents');
const plistPath = (agentsDir: string) => join(agentsDir, `${LOGIN_LABEL}.plist`);

const realLoginItemAllowed = (): boolean =>
  process.platform === 'darwin' && usesDefaultFolders(process.env, homedir());

/**
 * The LaunchAgents folder to look in, or null when there is none to look at: the real one is
 * only read on a Mac and never for a throwaway office (CLAUDE_ROOM_HOME or CLAUDE_CONFIG_DIR).
 */
const agentsDirToRead = (agentsDir?: string): string | null =>
  agentsDir ?? (realLoginItemAllowed() ? defaultAgentsDir() : null);

/** True when the LaunchAgent file is in place. */
export function loginItemOn(agentsDir?: string): boolean {
  const dir = agentsDirToRead(agentsDir);
  return dir !== null && existsSync(plistPath(dir));
}

export type LoginItemState = 'off' | 'on' | 'node-missing';

/**
 * 'node-missing' when the login item runs a Node.js that is gone (for example removed by nvm
 * or a Homebrew upgrade): launchd then cannot start the office, and says nothing.
 */
export function loginItemState(agentsDir?: string): LoginItemState {
  const dir = agentsDirToRead(agentsDir);
  if (dir === null) return 'off';
  try {
    const node = plistNode(readFileSync(plistPath(dir), 'utf8'));
    return node && existsSync(node) ? 'on' : 'node-missing';
  } catch {
    return 'off';
  }
}

export type Run = (cmd: string, args: string[]) => void;
const runQuietly: Run = (cmd, args) => void execFileSync(cmd, args, { stdio: 'ignore' });

export interface LoginItemOptions {
  yes: boolean;
  platform?: NodeJS.Platform;
  /** Where the plist goes; ~/Library/LaunchAgents when left out. */
  agentsDir?: string;
  /** Runs launchctl; replaced in tests. */
  run?: Run;
  /** Asks /health on the port; replaced in tests. */
  ask?: (port: number) => Promise<HealthInfo | null>;
  /** Stops a background office before its copy is deleted; replaced in tests. */
  stopOffice?: (port: number) => Promise<boolean>;
  /** Where the built office is (dist/); found next to the CLI when left out. */
  from?: string;
  port?: number;
}

/** Re-exported for the tests and callers that knew it here first. */
export { LOGIN_LABEL, plistText };

const uid = () => process.getuid?.() ?? 0;

function explain(): void {
  console.log(`\n${bold('Start at login')} starts the office when you log in to your Mac.`);
  console.log(dim('  It runs in the background, with no window and no browser tab.'));
  console.log(dim('  See or stop it with: npx claude-room status, npx claude-room stop\n'));
}

/** Unloads the LaunchAgent; it may not be loaded, which is fine. */
function unload(run: Run): void {
  try {
    run('launchctl', ['bootout', `gui/${uid()}/${LOGIN_LABEL}`]);
  } catch {
    // Not loaded right now.
  }
}

/**
 * Unloads the LaunchAgent. launchd also stops the office it started, so this says true when a
 * background office answered on the port before and is gone after.
 */
async function unloadStopsOffice(opts: LoginItemOptions, run: Run): Promise<boolean> {
  const ask = opts.ask ?? healthInfo;
  const port = opts.port ?? DEFAULT_PORT;
  const before = await ask(port);
  unload(run);
  return before?.background === true && (await waitUntilGone(port, STOP_WAIT_MS, ask));
}

function writeAndLoad(opts: LoginItemOptions, agentsDir: string, run: Run): void {
  const file = plistPath(agentsDir);
  const app = ensureApp(pkg.version, opts.from);
  const port = opts.port ?? DEFAULT_PORT;
  mkdirSync(agentsDir, { recursive: true });
  replacePrivateFile(
    file,
    // launchd gives agents a bare PATH; keep this shell's so the office finds gh like here.
    plistText(process.execPath, join(app, 'office.mjs'), port, officeLogPath(), process.env.PATH),
  );
  run('launchctl', ['bootstrap', `gui/${uid()}`, file]);
}

async function turnOn(opts: LoginItemOptions, agentsDir: string, run: Run): Promise<boolean> {
  explain();
  if (!(await confirm('Start the office when you log in?', opts.yes))) {
    console.log(orange('Skipped. Start at login stays off.'));
    return false;
  }
  // Always unload first: launchd may still hold the job even when its file was deleted by hand.
  const stopped = await unloadStopsOffice(opts, run);
  try {
    writeAndLoad(opts, agentsDir, run);
  } catch (err) {
    rmSync(plistPath(agentsDir), { force: true });
    console.log(orange(`Start at login could not be turned on: ${(err as Error).message}`));
    if (stopped)
      console.log(dim('  The office it had started was stopped. Start it with: npx claude-room'));
    return false;
  }
  console.log(green('✓ The office starts when you log in.'));
  if (stopped) console.log(dim('  The office it had started was restarted with the new setting.'));
  console.log(dim(`  It runs with Node.js at ${process.execPath}.`));
  console.log(dim('  After you remove or upgrade that Node.js, run this command again.'));
  console.log(dim('  Turn it off with: npx claude-room install --no-start-at-login'));
  return true;
}

async function turnOff(opts: LoginItemOptions, agentsDir: string, run: Run): Promise<boolean> {
  const file = plistPath(agentsDir);
  const wasOn = existsSync(file);
  const stopped = await unloadStopsOffice(opts, run);
  rmSync(file, { force: true });
  // Nothing else starts the app copy once autostart is off too.
  if (!autostartOn()) await retireApp({ ...opts, port: opts.port ?? DEFAULT_PORT });
  console.log(green(wasOn ? '✓ Start at login is off.' : '✓ Start at login is already off.'));
  if (stopped) {
    console.log(dim('  The office it had started was stopped too.'));
    console.log(dim('  Start it again with: npx claude-room'));
  }
  return true;
}

export async function setStartAtLogin(opts: LoginItemOptions, on: boolean): Promise<boolean> {
  if ((opts.platform ?? process.platform) !== 'darwin') {
    console.log(orange(NOT_MAC));
    return false;
  }
  // The real login item always runs the real office, never a throwaway one.
  if (opts.agentsDir === undefined && !realLoginItemAllowed()) {
    console.log(
      orange('Start at login is off while CLAUDE_ROOM_HOME or CLAUDE_CONFIG_DIR is set.'),
    );
    return false;
  }
  const agentsDir = opts.agentsDir ?? defaultAgentsDir();
  const run = opts.run ?? runQuietly;
  return on ? turnOn(opts, agentsDir, run) : turnOff(opts, agentsDir, run);
}

/** `uninstall`: unloads and removes the LaunchAgent, which also stops an office it started. */
export function removeLoginItem(agentsDir = defaultAgentsDir(), run: Run = runQuietly): void {
  // The real LaunchAgents folder: only on a Mac, and never from a throwaway office.
  if (agentsDir === defaultAgentsDir() && !realLoginItemAllowed()) return;
  if (!existsSync(plistPath(agentsDir))) return;
  unload(run);
  rmSync(plistPath(agentsDir), { force: true });
  console.log(green('✓ Start at login is off.'));
  console.log(dim('  If the office was started at login, it has stopped too.'));
}
