/**
 * The office starts by itself: the emit hook's side of it. Pure decisions plus a spawn helper.
 * It is bundled into emit.mjs, so it uses only Node built-ins (no zod), never prints and never
 * throws. Claude Code must not notice it.
 */
import { spawn as nodeSpawn } from 'node:child_process';
import {
  closeSync,
  existsSync,
  linkSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';

/** A lock older than this was left by a start that crashed, so it is replaced. */
export const LOCK_STALE_MS = 30_000;
/** How long the hook keeps trying to deliver once it has started the office. */
export const RETRY_WINDOW_MS = 2_000;
export const RETRY_EVERY_MS = 200;
/**
 * After a start that did not answer in time, sessions skip the start (and the 2 s wait) for
 * this long, so a port held by another program or an office that crashes at once never makes
 * every session slower.
 */
export const FAILED_BACKOFF_MS = 5 * 60_000;
/** Written when the hook started the office and it never answered; see FAILED_BACKOFF_MS. */
export const FAILED_STAMP = 'autostart.failed';

const roomOf = (home: string) => join(home, '.claude-room');

/** One spelling per folder: resolved (no trailing slash) and, when it exists, symlinks followed. */
const canonical = (p: string): string => {
  const plain = resolve(p);
  try {
    return realpathSync.native(plain);
  } catch {
    return plain;
  }
};

/** True when the variable is unset or names the default folder, however it is spelled. */
const isDefault = (value: string | undefined, fallback: string): boolean =>
  value === undefined || canonical(value) === canonical(fallback);

/** True when CLAUDE_ROOM_HOME and CLAUDE_CONFIG_DIR are unset or name the default folders. */
export const usesDefaultFolders = (env: NodeJS.ProcessEnv, home: string): boolean =>
  isDefault(env.CLAUDE_ROOM_HOME, roomOf(home)) &&
  isDefault(env.CLAUDE_CONFIG_DIR, join(home, '.claude'));

/** True when autostart.json holds {"version":1,"enabled":true}. Anything else means off. */
function enabledIn(text: string | null): boolean {
  try {
    const parsed: unknown = text === null ? null : JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) return false;
    const setting = parsed as { version?: unknown; enabled?: unknown };
    return setting.version === 1 && setting.enabled === true;
  } catch {
    return false;
  }
}

/**
 * True only when the user turned autostart on, the app copy is there, and nothing points the
 * room or Claude Code somewhere else (tests and throwaway offices never start the real one).
 */
export function shouldAutostart(
  env: NodeJS.ProcessEnv,
  home: string,
  read: (p: string) => string | null,
): boolean {
  if (env.CLAUDE_ROOM_NO_AUTOSTART === '1') return false;
  const room = roomOf(home);
  if (!usesDefaultFolders(env, home)) return false;
  if (!enabledIn(read(join(room, 'autostart.json')))) return false;
  return read(join(room, 'app', 'office.mjs')) !== null;
}

/**
 * Reads a file for shouldAutostart; a missing or unreadable file is null. The office bundle
 * is large, so for it only its presence is checked.
 */
export function readOrNull(p: string): string | null {
  try {
    if (p.endsWith('office.mjs')) return existsSync(p) ? '' : null;
    return readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

const createLock = (file: string): boolean => {
  try {
    closeSync(openSync(file, 'wx'));
    return true;
  } catch {
    return false;
  }
};

const isStale = (file: string, now: number): boolean => {
  try {
    return now - statSync(file).mtimeMs > LOCK_STALE_MS;
  } catch {
    return false;
  }
};

/**
 * Moves a stale lock aside and takes a new one. Moving (not deleting) means two hooks that
 * both saw it stale cannot both win: only one rename succeeds. If what was moved turns out
 * to be a fresh lock another hook just took, it is put back with link, which never replaces
 * a lock a third hook took in the meantime. The rename is a parameter so tests can race it.
 */
export function replaceStale(
  file: string,
  now: number,
  rename: (from: string, to: string) => void = renameSync,
): boolean {
  const aside = `${file}.${process.pid}.stale`;
  try {
    rename(file, aside);
  } catch {
    return false;
  }
  if (!isStale(aside, now)) {
    try {
      linkSync(aside, file);
    } catch {
      // A newer lock is already in place, so that hook's start is under way.
    }
    rmSync(aside, { force: true });
    return false;
  }
  rmSync(aside, { force: true });
  return createLock(file);
}

/** True for exactly one hook at a time; a lock older than 30 s is ignored and replaced. */
export function takeLock(file: string, now: number): boolean {
  if (createLock(file)) return true;
  return isStale(file, now) && replaceStale(file, now);
}

/** The spawn options the office gets: on its own, hidden, and run from the app folder. */
export function officeSpawnOptions(appDir: string, port: number, fd: number) {
  return {
    detached: true,
    // Windows gives a detached console child its own window: hide it.
    windowsHide: true,
    cwd: appDir,
    stdio: ['ignore', fd, fd] as ['ignore', number, number],
    env: { ...process.env, CLAUDE_ROOM_PORT: String(port) },
  };
}

export type Spawn = typeof nodeSpawn;

/**
 * Starts app/office.mjs on its own, with its output in the log. It runs from the app folder,
 * not the folder of the session that started it. Never throws.
 */
export function launchOffice(
  appDir: string,
  port: number,
  log: string,
  spawn: Spawn = nodeSpawn,
): void {
  let fd: number | null = null;
  try {
    fd = openSync(log, 'a', 0o600);
    const args = [join(appDir, 'office.mjs'), '--port', String(port)];
    const child = spawn(process.execPath, args, officeSpawnOptions(appDir, port, fd));
    child.on('error', () => undefined);
    child.unref();
  } catch {
    // Intentionally silent: the session goes on without the office.
  } finally {
    if (fd !== null) closeSync(fd);
  }
}

/** True while a start that failed is recent enough to skip trying again. */
export function failedRecently(file: string, now: number): boolean {
  try {
    // The file clock can run a little ahead of Date.now(), so a stamp "from the future" counts.
    return Math.abs(now - statSync(file).mtimeMs) < FAILED_BACKOFF_MS;
  } catch {
    return false;
  }
}

const markFailed = (file: string): void => {
  try {
    writeFileSync(file, `${new Date().toISOString()}\n`, { mode: 0o600 });
  } catch {
    // Without the stamp the next session just tries again.
  }
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Tries the send until it works or the window has passed. Each try gets only the time that
 * is left, so a port held by a program that never answers cannot stretch the wait.
 */
export async function retrySend(
  send: (timeoutMs: number) => Promise<boolean>,
  opts: { windowMs: number; everyMs: number },
): Promise<boolean> {
  const deadline = Date.now() + opts.windowMs;
  for (;;) {
    await pause(Math.max(0, Math.min(opts.everyMs, deadline - Date.now())));
    const left = deadline - Date.now();
    if (left <= 0) return false;
    if (await send(left)) return true;
  }
}

/**
 * After a SessionStart could not be delivered: start the office (one hook only, thanks to the
 * lock) and keep trying to deliver for up to 2 s. Hooks that lost the lock still retry, so
 * every session that started at once gets its first event in. When a start did not answer,
 * sessions skip all of this for a few minutes (FAILED_BACKOFF_MS).
 */
export async function autostartAndRetry(opts: {
  env: NodeJS.ProcessEnv;
  home: string;
  port: number;
  send: (timeoutMs: number) => Promise<boolean>;
  spawn?: Spawn;
  windowMs?: number;
}): Promise<boolean> {
  if (!shouldAutostart(opts.env, opts.home, readOrNull)) return false;
  const room = roomOf(opts.home);
  const failed = join(room, FAILED_STAMP);
  if (failedRecently(failed, Date.now())) return false;
  const lock = join(room, 'autostart.lock');
  const mine = takeLock(lock, Date.now());
  if (mine) launchOffice(join(room, 'app'), opts.port, join(room, 'office.log'), opts.spawn);
  const windowMs = opts.windowMs ?? RETRY_WINDOW_MS;
  const sent = await retrySend(opts.send, { windowMs, everyMs: RETRY_EVERY_MS });
  if (sent && mine) rmSync(lock, { force: true });
  if (sent) rmSync(failed, { force: true });
  else if (mine) markFailed(failed);
  return sent;
}
