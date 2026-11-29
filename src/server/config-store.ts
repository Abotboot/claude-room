import { readFileSync } from 'node:fs';
import { emptyConfig, parseConfig, type RoomConfig } from '../shared/config';
import { replacePrivateFile } from './audit';

/** Reads config.json; a missing, broken or invalid file falls back to an empty config. */
export function loadConfig(file: string): RoomConfig {
  try {
    return parseConfig(JSON.parse(readFileSync(file, 'utf8'))) ?? emptyConfig();
  } catch {
    return emptyConfig();
  }
}

/**
 * Writes via a private temp file and rename so a crash never leaves a half-written config, and
 * a symlink planted in the room dir is never written through.
 */
export function saveConfig(file: string, config: RoomConfig): void {
  replacePrivateFile(file, `${JSON.stringify(config, null, 2)}\n`);
}
