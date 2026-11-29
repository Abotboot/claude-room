/**
 * Private files in the room dir: the approvals audit log (one JSON line per outcome,
 * size-capped) and the per-launch server secret. The dir is always 0700, files 0600, and a
 * symlink planted in place of a file is never followed.
 */
import {
  chmodSync,
  closeSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  renameSync,
  writeSync,
} from 'node:fs';
import { dirname } from 'node:path';

/** Past this size the log moves to approvals.log.1 (one old file is kept). */
export const MAX_AUDIT_BYTES = 5_000_000;

/** O_NOFOLLOW where the platform has it (not on Windows, where lstat below still guards). */
const NOFOLLOW = constants.O_NOFOLLOW ?? 0;

/** Creates the dir if needed and forces it to 0700 (an existing one may have been 0755). */
export function ensurePrivateDir(dir: string): void {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
}

const isSymlink = (file: string): boolean => {
  try {
    return lstatSync(file).isSymbolicLink();
  } catch {
    return false;
  }
};

/** Opens for writing without ever following a symlink. Throws if one is in the way. */
function openPrivate(file: string, flags: number): number {
  if (isSymlink(file)) throw new Error(`refusing to write through a symlink: ${file}`);
  return openSync(file, flags | NOFOLLOW, 0o600);
}

function writeAll(file: string, text: string, flags: number): void {
  const fd = openPrivate(file, flags);
  try {
    writeSync(fd, text);
  } finally {
    closeSync(fd);
  }
}

/** Replaces a small private file (0600), e.g. the server secret. Throws if it cannot. */
export function writePrivateFile(file: string, text: string): void {
  ensurePrivateDir(dirname(file));
  writeAll(file, text, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC);
  chmodSync(file, 0o600);
}

/**
 * Atomically replaces a private room file (config, settings): a 0600 temp file written without
 * following symlinks, then renamed over the old one, so a crash never leaves half a file.
 */
export function replacePrivateFile(file: string, text: string): void {
  const tmp = `${file}.tmp-${process.pid}`;
  writePrivateFile(tmp, text);
  renameSync(tmp, file);
}

/**
 * Best effort at server start: make the room dir private and tighten an existing log to 0600.
 * Never throws; if the log still cannot be written, decisions fail closed later.
 */
export function prepareAuditFile(file: string): void {
  try {
    ensurePrivateDir(dirname(file));
    if (existsSync(file) && !isSymlink(file)) chmodSync(file, 0o600);
  } catch {
    // Reported where it matters: appendAudit throws and the decision is refused.
  }
}

/** Appends one line, rotating first if the log is too big. Throws if it cannot write. */
export function appendAudit(file: string, line: string, maxBytes = MAX_AUDIT_BYTES): void {
  ensurePrivateDir(dirname(file));
  if (!isSymlink(file) && existsSync(file) && lstatSync(file).size > maxBytes) {
    renameSync(file, `${file}.1`);
  }
  writeAll(file, line, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT);
}
