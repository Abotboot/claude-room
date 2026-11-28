/**
 * server.json in the room dir: the per-launch secret the permission hook proves it knows,
 * and the port. Written only once this server is really listening, so a second start that
 * finds the office already running never replaces the live secret.
 */
import { readFileSync, rmSync } from 'node:fs';
import { writePrivateFile } from '../server/audit';
import { newServerSecret, parseServerInfo } from '../server/hook-auth';
import { serverInfoPath } from './paths';

/** Writes the secret (0600 file, 0700 dir) and returns it. Throws if it cannot. */
export function publishServerInfo(port: number, secret = newServerSecret()): string {
  writePrivateFile(serverInfoPath(), `${JSON.stringify({ secret, port, pid: process.pid })}\n`);
  return secret;
}

/** Removes server.json on stop, unless another office has replaced it since. */
export function removeServerInfo(secret: string): void {
  try {
    const info = parseServerInfo(readFileSync(serverInfoPath(), 'utf8'));
    if (info?.secret === secret) rmSync(serverInfoPath(), { force: true });
  } catch {
    // Already gone.
  }
}
