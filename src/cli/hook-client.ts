/**
 * What the opt-in hooks (permission.mjs, message.mjs) share: the server.json next to the
 * installed script is the only trust root, and the server proves it knows the secret before a
 * hook sends anything. Node built-ins only: each hook is bundled on its own.
 */
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  helloProof,
  newChallenge,
  parseServerInfo,
  proofMatches,
  type ServerInfo,
} from '../server/hook-auth';

/** How long the server gets to prove itself before the hook gives up. */
const HELLO_TIMEOUT_MS = 2_000;
const STDIN_TIMEOUT_MS = 2_000;
const MAX_RESPONSE = 1_024;

/** The room dir is where this script was installed; never taken from the environment. */
export const roomDir = (): string => dirname(fileURLToPath(import.meta.url));

export function readServerInfo(): ServerInfo | null {
  try {
    return parseServerInfo(readFileSync(join(roomDir(), 'server.json'), 'utf8'));
  } catch {
    return null;
  }
}

/** False only when the pid surely does not exist (ESRCH): server.json is stale. */
export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

export type Hello = 'ok' | 'down' | 'impostor';

/**
 * Step 1: the server proves it knows the secret before we send a single byte of the command.
 * Whatever squats on the port (after a crash, say) learns nothing.
 */
export function hello(info: ServerInfo): Promise<Hello> {
  const challenge = newChallenge();
  return new Promise((done) => {
    let reached = false;
    const req = request(
      {
        host: '127.0.0.1',
        port: info.port,
        method: 'GET',
        path: `/api/hook-hello?c=${challenge}`,
        headers: { host: `127.0.0.1:${info.port}` },
        timeout: HELLO_TIMEOUT_MS,
      },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (c: string) => {
          text += c;
          if (text.length > MAX_RESPONSE) res.destroy();
        });
        res.on('end', () => {
          try {
            const { proof } = JSON.parse(text) as { proof?: unknown };
            const ok =
              res.statusCode === 200 && proofMatches(proof, helloProof(info.secret, challenge));
            done(ok ? 'ok' : 'impostor');
          } catch {
            done('impostor');
          }
        });
        res.on('error', () => done('impostor'));
        res.on('close', () => done('impostor'));
      },
    );
    req.on('socket', (socket) => socket.on('connect', () => (reached = true)));
    req.on('timeout', () => req.destroy());
    req.on('error', () => done(reached ? 'impostor' : 'down'));
    req.end();
  });
}

export function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let data = '';
    const done = () => resolve(data);
    const timer = setTimeout(done, STDIN_TIMEOUT_MS);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => (data += c));
    process.stdin.on('end', () => {
      clearTimeout(timer);
      done();
    });
    process.stdin.on('error', done);
  });
}
