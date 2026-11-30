/** `claude-room doctor`: gathers the facts, then prints each check with its fix. */
import { accessSync, constants, existsSync, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import pkg from '../../package.json';
import { isAlive } from './hook-client';
import { parseServerInfo } from '../server/hook-auth';
import { doctorChecks, type Check, type DoctorFacts, type SettingsFacts } from './doctor-checks';
import { githubOn } from './github-cmd';
import {
  addApproveHook,
  buildCommand,
  hasApproveHook,
  hasHooks,
  hasMessageHook,
  HOOK_EVENTS,
} from './hooks-config';
import { messagesOn, ownMessageCommand } from './messages-cmd';
import {
  auditLogPath,
  emitterPath,
  githubSettingPath,
  globalSettingsPath,
  messageHookPath,
  messageLogPath,
  appDir,
  autostartFailedPath,
  officeLogPath,
  permissionHookPath,
  projectSettingsPath,
  serverInfoPath,
} from './paths';
import { loginItemOn, loginItemState } from './login-item';
import { autostartOn, autostartWorksHere } from './autostart-cmd';
import { failedRecently } from './autostart';
import { pluginEnabled } from './plugin';
import { portStatus } from './probe';
import { readSettings } from './settings-file';
import { dim, green, orange, red } from './ui';

/** Hooks fall back to this port when CLAUDE_ROOM_PORT is not set (see emit.ts). */
export const HOOK_DEFAULT_PORT = 4777;

function readAll(): { facts: SettingsFacts[]; values: unknown[] } {
  const files = [globalSettingsPath(), projectSettingsPath()];
  const read = files.map((file) => {
    try {
      return { file, error: null, settings: readSettings(file).settings };
    } catch (err) {
      return { file, error: (err as Error).message, settings: {} };
    }
  });
  return {
    facts: read.map(({ file, error }) => ({ file, error })),
    values: read.map((r) => r.settings),
  };
}

/** Looks the gh command up on PATH without running it (doctor never talks to GitHub). */
export function onPath(name: string, path = process.env.PATH ?? ''): boolean {
  const names = process.platform === 'win32' ? [`${name}.exe`, `${name}.cmd`] : [name];
  return path
    .split(delimiter)
    .filter(Boolean)
    .some((dir) =>
      names.some((n) => {
        try {
          accessSync(join(dir, n), constants.X_OK);
          return true;
        } catch {
          return false;
        }
      }),
    );
}

function readServerInfoFile(): { port: number; alive: boolean } | null {
  try {
    const info = parseServerInfo(readFileSync(serverInfoPath(), 'utf8'));
    return info ? { port: info.port, alive: isAlive(info.pid) } : null;
  } catch {
    return null;
  }
}

export async function gatherFacts(port: number, hookPortEnv?: string): Promise<DoctorFacts> {
  const { facts, values } = readAll();
  const [global = {}, project = {}] = values;
  const emitCmd = buildCommand(emitterPath());
  const approveCmd = buildCommand(permissionHookPath());
  const messageCmd = ownMessageCommand();
  const approveOn = values.some((s) => hasApproveHook(s, approveCmd));
  const messages = messagesOn();
  return {
    node: process.versions.node,
    settings: facts,
    emitter: { path: emitterPath(), exists: existsSync(emitterPath()) },
    hooks: {
      global: hasHooks(global, emitCmd),
      project: hasHooks(project, emitCmd),
      plugin: pluginEnabled(global),
    },
    approve: {
      on: approveOn,
      changed: approveOn && values.some((s) => addApproveHook(s, approveCmd).differs),
      scriptExists: existsSync(permissionHookPath()),
      auditLog: auditLogPath(),
    },
    messages: {
      on: messages,
      changed: !messages && values.some((s) => hasMessageHook(s, messageCmd)),
      scriptExists: existsSync(messageHookPath()),
      log: messageLogPath(),
    },
    github: {
      on: githubOn(),
      broken: !githubOn() && existsSync(githubSettingPath()) && !githubOff(),
      ghFound: onPath('gh'),
    },
    port: {
      checked: port,
      hooks: Number(hookPortEnv) || HOOK_DEFAULT_PORT,
      fallback: HOOK_DEFAULT_PORT,
    },
    server: await portStatus(port),
    serverInfo: readServerInfoFile(),
    loginItem: loginItemState(),
    autostart: {
      on: autostartOn(),
      appVersion: appVersion(),
      loginItem: loginItemOn(),
      version: pkg.version,
      blocked: !autostartWorksHere(),
      failed: failedRecently(autostartFailedPath(), Date.now()) ? { log: officeLogPath() } : null,
    },
  };
}

/** The app copy's version.txt; null when the copy or its office.mjs is missing. */
function appVersion(): string | null {
  try {
    if (!existsSync(join(appDir(), 'office.mjs'))) return null;
    return readFileSync(join(appDir(), 'version.txt'), 'utf8').trim();
  } catch {
    return null;
  }
}

/** github.json says "off" in so many words (the --no-github file), as opposed to broken. */
function githubOff(): boolean {
  try {
    const v = JSON.parse(readFileSync(githubSettingPath(), 'utf8')) as unknown;
    return typeof v === 'object' && v !== null && (v as { enabled?: unknown }).enabled === false;
  } catch {
    return false;
  }
}

const MARK: Record<Check['status'], (s: string) => string> = {
  ok: () => green('✓'),
  fail: () => red('✗'),
  info: () => dim('·'),
};

export function printCheck(c: Check): void {
  const fix = c.fix ? dim(`  → ${c.fix}`) : '';
  console.log(`${MARK[c.status]('')} ${c.text}${fix}`);
}

export async function doctor(port: number): Promise<void> {
  const checks = doctorChecks(await gatherFacts(port, process.env.CLAUDE_ROOM_PORT));
  for (const c of checks) printCheck(c);
  const problems = checks.filter((c) => c.status === 'fail').length;
  console.log(
    problems === 0
      ? green('\nAll good.')
      : orange(`\n${problems} thing${problems === 1 ? '' : 's'} to fix: follow the → lines.`),
  );
  console.log(dim(`Events watched: ${HOOK_EVENTS.join(', ')}`));
}
