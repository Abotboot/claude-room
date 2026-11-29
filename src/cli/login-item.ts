/**
 * Opt-in, macOS only: start the office when you log in ("--start-at-login"). A LaunchAgent
 * runs the same private app copy the hook starts (CLAUDE_ROOM_HOME/app/office.mjs), once at
 * login (RunAtLoad), and never restarts it on its own (KeepAlive false).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import pkg from '../../package.json';
import { replacePrivateFile } from '../server/audit';
import { DEFAULT_PORT } from '../server/server';
import { autostartOn, ensureApp, removeApp } from './autostart-cmd';
import { usesDefaultFolders } from './autostart';
import { officeLogPath } from './paths';
import { bold, confirm, dim, green, orange } from './ui';

export const LOGIN_LABEL = 'com.claude-room.office';
const NOT_MAC =
  'Start at login is only on macOS for now. The office still starts with your Claude Code sessions.';

const defaultAgentsDir = () => join(homedir(), 'Library', 'LaunchAgents');
const plistPath = (agentsDir: string) => join(agentsDir, `${LOGIN_LABEL}.plist`);

const XML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};
const xml = (s: string): string => s.replace(/[&<>"']/g, (c) => XML_ESCAPES[c] ?? c);
const str = (s: string) => `<string>${xml(s)}</string>`;

/** The LaunchAgent: runs `node office.mjs --port <port>` once at login, output to the log. */
export function plistText(node: string, office: string, port: number, log: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  ${str(LOGIN_LABEL)}
  <key>ProgramArguments</key>
  <array>
    ${str(node)}
    ${str(office)}
    ${str('--port')}
    ${str(String(port))}
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <false/>
  <key>StandardOutPath</key>
  ${str(log)}
  <key>StandardErrorPath</key>
  ${str(log)}
</dict>
</plist>
`;
}

/** True when the LaunchAgent file is in place. */
export const loginItemOn = (agentsDir = defaultAgentsDir()): boolean =>
  existsSync(plistPath(agentsDir));

export type Run = (cmd: string, args: string[]) => void;
const runQuietly: Run = (cmd, args) => void execFileSync(cmd, args, { stdio: 'ignore' });

export interface LoginItemOptions {
  yes: boolean;
  platform?: NodeJS.Platform;
  /** Where the plist goes; ~/Library/LaunchAgents when left out. */
  agentsDir?: string;
  /** Runs launchctl; replaced in tests. */
  run?: Run;
  /** Where the built office is (dist/); found next to the CLI when left out. */
  from?: string;
  port?: number;
}

const realLoginItemAllowed = (): boolean =>
  process.platform === 'darwin' && usesDefaultFolders(process.env, homedir());

const uid = () => process.getuid?.() ?? 0;

function explain(): void {
  console.log(`\n${bold('Start at login')} starts the office when you log in to your Mac.`);
  console.log(dim('  It runs in the background, with no window and no browser tab.'));
  console.log(dim('  See or stop it with: npx claude-room status, npx claude-room stop\n'));
}

async function turnOn(opts: LoginItemOptions, agentsDir: string, run: Run): Promise<boolean> {
  explain();
  if (!(await confirm('Start the office when you log in?', opts.yes))) {
    console.log(orange('Skipped. Start at login stays off.'));
    return false;
  }
  const file = plistPath(agentsDir);
  try {
    const app = ensureApp(pkg.version, opts.from);
    const port = opts.port ?? DEFAULT_PORT;
    // A login item that is already loaded must be unloaded before it can be loaded again.
    if (existsSync(file)) unload(run);
    mkdirSync(agentsDir, { recursive: true });
    replacePrivateFile(
      file,
      plistText(process.execPath, join(app, 'office.mjs'), port, officeLogPath()),
    );
    run('launchctl', ['bootstrap', `gui/${uid()}`, file]);
  } catch (err) {
    rmSync(file, { force: true });
    console.log(orange(`Start at login could not be turned on: ${(err as Error).message}`));
    return false;
  }
  console.log(green('✓ The office starts when you log in.'));
  console.log(dim('  Turn it off with: npx claude-room install --no-start-at-login'));
  return true;
}

/** Unloads the LaunchAgent; it may not be loaded, which is fine. */
function unload(run: Run): void {
  try {
    run('launchctl', ['bootout', `gui/${uid()}/${LOGIN_LABEL}`]);
  } catch {
    // Not loaded right now.
  }
}

function turnOff(agentsDir: string, run: Run): boolean {
  const file = plistPath(agentsDir);
  const wasOn = existsSync(file);
  unload(run);
  rmSync(file, { force: true });
  // Nothing else starts the app copy once autostart is off too.
  if (!autostartOn()) removeApp();
  console.log(green(wasOn ? '✓ Start at login is off.' : '✓ Start at login is already off.'));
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
  return on ? turnOn(opts, agentsDir, run) : turnOff(agentsDir, run);
}

/** `uninstall`: unloads and removes the LaunchAgent, quietly. */
export function removeLoginItem(agentsDir = defaultAgentsDir(), run: Run = runQuietly): void {
  // The real LaunchAgents folder: only on a Mac, and never from a throwaway office.
  if (agentsDir === defaultAgentsDir() && !realLoginItemAllowed()) return;
  if (!existsSync(plistPath(agentsDir))) return;
  unload(run);
  rmSync(plistPath(agentsDir), { force: true });
}
