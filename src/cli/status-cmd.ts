/**
 * `claude-room status` and `claude-room stop`: is the office running, how it was started,
 * and the two settings that start it by itself, each with the command that flips it.
 */
import { readFileSync, statSync } from 'node:fs';
import { parseServerInfo } from '../server/hook-auth';
import { autostartOn } from './autostart-cmd';
import { loginItemState, type LoginItemState } from './login-item';
import { healthInfo, waitUntilGone } from './probe';
import { serverInfoPath } from './paths';
import { dim, green, orange } from './ui';

const STOP_WAIT_MS = 5_000;

export interface StatusLines {
  running: boolean;
  lines: string[];
}

export interface StatusOptions {
  /** Where the login item lives; ~/Library/LaunchAgents when left out. */
  agentsDir?: string;
  /** Start at login is only on macOS; replaced in tests. */
  platform?: NodeJS.Platform;
}

/** The office's own server.json, when it is for this port. */
function serverInfoFor(port: number): { pid: number; since: Date } | null {
  try {
    const info = parseServerInfo(readFileSync(serverInfoPath(), 'utf8'));
    if (!info || info.port !== port) return null;
    return { pid: info.pid, since: statSync(serverInfoPath()).mtime };
  } catch {
    return null;
  }
}

const onOff = (on: boolean) => (on ? 'on' : 'off');
const flip = (flag: string, on: boolean) =>
  dim(`(change: npx claude-room install --${on ? 'no-' : ''}${flag})`);

function loginLine(state: LoginItemState): string {
  if (state === 'node-missing')
    return orange(
      'Starts at login (macOS): on, but the Node.js it runs is gone, so it cannot start. ' +
        'Fix: npx claude-room install --start-at-login',
    );
  const on = state === 'on';
  return `Starts at login (macOS): ${onOff(on)} ${flip('start-at-login', on)}`;
}

export async function status(port: number, opts: StatusOptions = {}): Promise<StatusLines> {
  const info = await healthInfo(port);
  const how = info?.background ? 'in the background' : 'started from a terminal';
  const since = info ? serverInfoFor(port)?.since : undefined;
  const auto = autostartOn();
  const mac = (opts.platform ?? process.platform) === 'darwin';
  const lines = [
    info ? green(`Claude Room is running, ${how}.`) : orange('Claude Room is not running.'),
    ...(since ? [`Since: ${since.toLocaleString()}`] : []),
    `Port: ${port}`,
    `Starts with Claude Code: ${onOff(auto)} ${flip('autostart', auto)}`,
    ...(mac ? [loginLine(loginItemState(opts.agentsDir))] : []),
  ];
  return { running: info !== null, lines };
}

export async function printStatus(port: number, opts: StatusOptions = {}): Promise<void> {
  for (const line of (await status(port, opts)).lines) console.log(line);
}

const notOurs = (port: number) => {
  console.log(orange(`Claude Room is running on port ${port}, but not from this setup.`));
  console.log(dim('  Stop it where it was started (Ctrl+C in its terminal).'));
  return false;
};

/**
 * Stops the office on this port, found through its server.json. The pid there must be the one
 * the office on the port reports, so a pid left behind by a crash is never signalled.
 * True once it has stopped.
 */
export async function stop(port: number): Promise<boolean> {
  const health = await healthInfo(port);
  if (!health) {
    console.log('Claude Room is not running.');
    return false;
  }
  const info = serverInfoFor(port);
  if (!info || health.pid !== info.pid) return notOurs(port);
  try {
    process.kill(info.pid, 'SIGTERM');
  } catch (err) {
    console.log(orange(`Claude Room could not be stopped: ${(err as Error).message}`));
    return false;
  }
  if (!(await waitUntilGone(port, STOP_WAIT_MS))) {
    console.log(orange('Claude Room is still running after 5 seconds.'));
    return false;
  }
  console.log(green('✓ Claude Room stopped.'));
  return true;
}
