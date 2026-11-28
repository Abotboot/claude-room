import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { emptyConfig, parseConfig, type RoomConfig } from '../shared/config';

/** Reads config.json; a missing, broken or invalid file falls back to an empty config. */
export function loadConfig(file: string): RoomConfig {
  try {
    return parseConfig(JSON.parse(readFileSync(file, 'utf8'))) ?? emptyConfig();
  } catch {
    return emptyConfig();
  }
}

/** Writes via a temp file and rename so a crash never leaves a half-written config. */
export function saveConfig(file: string, config: RoomConfig): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  renameSync(tmp, file);
}
