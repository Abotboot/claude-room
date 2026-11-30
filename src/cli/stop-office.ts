/**
 * Stopping the office on a port, found through its server.json. Kept apart from status-cmd so
 * the autostart setting can stop a background office before it deletes the copy it runs.
 */
import { readFileSync, statSync } from 'node:fs';
import { parseServerInfo } from '../server/hook-auth';
import { healthInfo, waitUntilGone } from './probe';
import { serverInfoPath } from './paths';
import { dim, green, orange } from './ui';

const STOP_WAIT_MS = 5_000;

/** The office's own server.json, when it is for this port. */
export function serverInfoFor(port: number): { pid: number; since: Date } | null {
  try {
    const info = parseServerInfo(readFileSync(serverInfoPath(), 'utf8'));
    if (!info || info.port !== port) return null;
    return { pid: info.pid, since: statSync(serverInfoPath()).mtime };
  } catch {
    return null;
  }
}

const notOurs = (port: number) => {
  console.log(orange(`Claude Room is running on port ${port}, but not from this setup.`));
  console.log(dim('  Stop it where it was started (Ctrl+C in its terminal).'));
  return false;
};

/**
 * Stops the office on this port, found through its server.json. The pid there must be the one
 * the office on the port reports, so a pid left behind by a crash is never signalled.
 * True once it has stopped.
 */
export async function stop(port: number): Promise<boolean> {
  const health = await healthInfo(port);
  if (!health) {
    console.log('Claude Room is not running.');
    return false;
  }
  const info = serverInfoFor(port);
  if (!info || health.pid !== info.pid) return notOurs(port);
  try {
    process.kill(info.pid, 'SIGTERM');
  } catch (err) {
    console.log(orange(`Claude Room could not be stopped: ${(err as Error).message}`));
    return false;
  }
  if (!(await waitUntilGone(port, STOP_WAIT_MS))) {
    console.log(orange('Claude Room is still running after 5 seconds.'));
    return false;
  }
  console.log(green('✓ Claude Room stopped.'));
  return true;
}
