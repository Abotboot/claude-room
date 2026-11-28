import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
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

/** Writes atomically. Returns the backup path, or null if there was no file to back up. */
export function writeSettingsWithBackup(
  file: string,
  settings: unknown,
  stamp = Date.now(),
): string | null {
  mkdirSync(dirname(file), { recursive: true });
  let backup: string | null = null;
  if (existsSync(file)) {
    backup = `${file}.bak-${stamp}`;
    copyFileSync(file, backup);
  }
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, `${JSON.stringify(settings, null, 2)}\n`);
  renameSync(tmp, file);
  return backup;
}
