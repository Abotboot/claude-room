import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';

export function readSettings(file: string): { exists: boolean; settings: unknown } {
  if (!existsSync(file)) return { exists: false, settings: {} };
  const text = readFileSync(file, 'utf8');
  if (text.trim() === '') return { exists: true, settings: {} };
  try {
    return { exists: true, settings: JSON.parse(text) };
  } catch (err) {
    throw new Error(
      `${file} is not valid JSON, so Claude Room will not touch it. Fix it first. (${(err as Error).message})`,
      { cause: err },
    );
  }
}

/**
 * Writes atomically. Returns the backup path, or null if there was no file to back up.
 * A settings file that is a symlink (dotfiles) stays one: the file it points to is updated.
 * The file keeps its permissions (settings can hold env secrets), and so does the backup.
 */
export function writeSettingsWithBackup(
  file: string,
  settings: unknown,
  stamp = Date.now(),
): string | null {
  mkdirSync(dirname(file), { recursive: true });
  const exists = existsSync(file);
  const target = exists ? realpathSync(file) : file;
  let backup: string | null = null;
  if (exists) {
    backup = `${file}.bak-${stamp}`;
    copyFileSync(target, backup);
  }
  const tmp = `${target}.tmp-${process.pid}`;
  writeFileSync(tmp, `${JSON.stringify(settings, null, 2)}\n`);
  if (exists) chmodSync(tmp, statSync(target).mode & 0o777);
  renameSync(tmp, target);
  return backup;
}
