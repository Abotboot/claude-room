/**
 * `claude-room status` and `claude-room stop`: is the office running, how it was started,
 * and the two settings that start it by itself, each with the command that flips it.
 */
import { autostartOn, autostartWorksHere, NOT_DEFAULT_FOLDERS } from './autostart-cmd';
import { failedRecently } from './autostart';
import { autostartFailedPath, officeLogPath } from './paths';
import { loginItemState, type LoginItemState } from './login-item';
import { healthInfo } from './probe';
import { serverInfoFor } from './stop-office';
import { dim, green, orange } from './ui';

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

/** The autostart line: on, off, or on but unable to do anything right now, and why. */
function autostartLine(): string {
  const auto = autostartOn();
  const line = `Starts with Claude Code: ${onOff(auto)} ${flip('autostart', auto)}`;
  if (!auto) return line;
  if (!autostartWorksHere()) return orange(`Starts with Claude Code: off. ${NOT_DEFAULT_FOLDERS}`);
  if (failedRecently(autostartFailedPath(), Date.now()))
    return orange(`${line}. The last start failed, see ${officeLogPath()}. It tries again soon.`);
  return line;
}

export async function status(port: number, opts: StatusOptions = {}): Promise<StatusLines> {
  const info = await healthInfo(port);
  const how = info?.background ? 'in the background' : 'started from a terminal';
  const since = info ? serverInfoFor(port)?.since : undefined;
  const mac = (opts.platform ?? process.platform) === 'darwin';
  const lines = [
    info ? green(`Claude Room is running, ${how}.`) : orange('Claude Room is not running.'),
    ...(since ? [`Since: ${since.toLocaleString()}`] : []),
    `Port: ${port}`,
    autostartLine(),
    ...(mac ? [loginLine(loginItemState(opts.agentsDir))] : []),
  ];
  return { running: info !== null, lines };
}

export async function printStatus(port: number, opts: StatusOptions = {}): Promise<void> {
  for (const line of (await status(port, opts)).lines) console.log(line);
}

export { stop } from './stop-office';
