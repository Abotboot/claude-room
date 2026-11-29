/** Asking a port who is there: a Claude Room office, another program, or nothing. */
import { request, type ClientRequest } from 'node:http';
import { connect } from 'node:net';

const PROBE_TIMEOUT_MS = 800;

export interface HealthInfo {
  version: string;
  /** Started by the hook or a login item, not from a terminal. */
  background: boolean;
}

/** What a Claude Room office on this port says about itself; null when none answers. */
export const healthInfo = (port: number): Promise<HealthInfo | null> =>
  new Promise((resolve) => {
    const req: ClientRequest = request(
      {
        host: '127.0.0.1',
        port,
        path: '/health',
        timeout: PROBE_TIMEOUT_MS,
        // One question, no pooled socket left behind to keep the process alive.
        agent: false,
        headers: { host: `127.0.0.1:${port}` },
      },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => {
          req.destroy();
          resolve(parseHealth(body));
        });
      },
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
    req.end();
  });

function parseHealth(body: string): HealthInfo | null {
  try {
    const v = JSON.parse(body) as { name?: unknown; version?: unknown; background?: unknown };
    if (v?.name !== 'claude-room') return null;
    return {
      version: typeof v.version === 'string' ? v.version : 'unknown',
      background: v.background === true,
    };
  } catch {
    return null;
  }
}

/** True when a Claude Room office answers /health on this port. */
export const health = async (port: number): Promise<boolean> => (await healthInfo(port)) !== null;

/** True when anything accepts a connection on this port. */
export const listening = (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port });
    const done = (yes: boolean) => {
      socket.destroy();
      resolve(yes);
    };
    socket.setTimeout(PROBE_TIMEOUT_MS, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });

export async function portStatus(port: number): Promise<'office' | 'other' | 'nothing'> {
  if (await health(port)) return 'office';
  return (await listening(port)) ? 'other' : 'nothing';
}
