/**
 * `claude-room status` and `claude-room stop`: is the office running, how it was started,
 * and the two settings that start it by itself, each with the command that flips it.
 */
import { readFileSync, statSync } from 'node:fs';
import { parseServerInfo } from '../server/hook-auth';
import { autostartOn } from './autostart-cmd';
import { loginItemOn } from './login-item';
import { healthInfo } from './probe';
import { serverInfoPath } from './paths';
import { dim, green, orange } from './ui';

const STOP_WAIT_MS = 5_000;
const STOP_POLL_MS = 100;

export interface StatusLines {
  running: boolean;
  lines: string[];
}

export interface StatusOptions {
  /** Where the login item lives; ~/Library/LaunchAgents when left out. */
  agentsDir?: string;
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

export async function status(port: number, opts: StatusOptions = {}): Promise<StatusLines> {
  const info = await healthInfo(port);
  const how = info?.background ? 'in the background' : 'started from a terminal';
  const since = info ? serverInfoFor(port)?.since : undefined;
  const auto = autostartOn();
  const login = loginItemOn(opts.agentsDir);
  const lines = [
    info ? green(`Claude Room is running, ${how}.`) : orange('Claude Room is not running.'),
    ...(since ? [`Since: ${since.toLocaleString()}`] : []),
    `Port: ${port}`,
    `Starts with Claude Code: ${onOff(auto)} ${flip('autostart', auto)}`,
    `Starts at login (macOS): ${onOff(login)} ${flip('start-at-login', login)}`,
  ];
  return { running: info !== null, lines };
}

export async function printStatus(port: number, opts: StatusOptions = {}): Promise<void> {
  for (const line of (await status(port, opts)).lines) console.log(line);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Waits until nothing answers /health on the port; false when it still does after 5 s. */
async function waitUntilGone(port: number): Promise<boolean> {
  const until = Date.now() + STOP_WAIT_MS;
  while (Date.now() < until) {
    if (!(await healthInfo(port))) return true;
    await sleep(STOP_POLL_MS);
  }
  return false;
}

/** Stops the office on this port, found through its server.json. True once it has stopped. */
export async function stop(port: number): Promise<boolean> {
  if (!(await healthInfo(port))) {
    console.log('Claude Room is not running.');
    return false;
  }
  const info = serverInfoFor(port);
  if (!info) {
    console.log(orange(`Claude Room is running on port ${port}, but not from this setup.`));
    console.log(dim('  Stop it where it was started (Ctrl+C in its terminal).'));
    return false;
  }
  try {
    process.kill(info.pid, 'SIGTERM');
  } catch (err) {
    console.log(orange(`Claude Room could not be stopped: ${(err as Error).message}`));
    return false;
  }
  if (!(await waitUntilGone(port))) {
    console.log(orange('Claude Room is still running after 5 seconds.'));
    return false;
  }
  console.log(green('✓ Claude Room stopped.'));
  return true;
}
