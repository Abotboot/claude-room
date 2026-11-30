/**
 * The port the office for this home (CLAUDE_ROOM_HOME) is running on, as it recorded it in its
 * server.json. Lets `status`, `stop` and `doctor` find a throwaway office on another port
 * without --port.
 */
import { readFileSync } from 'node:fs';
import { parseServerInfo } from '../server/hook-auth';
import { isAlive } from './hook-client';
import { serverInfoPath } from './paths';

/** The recorded port, or null when nothing is recorded or that office is no longer running. */
export function recordedPort(): number | null {
  try {
    const info = parseServerInfo(readFileSync(serverInfoPath(), 'utf8'));
    return info && isAlive(info.pid) ? info.port : null;
  } catch {
    return null;
  }
}
