/** Asking a port who is there: a Claude Room office, another program, or nothing. */
import { request, type ClientRequest } from 'node:http';
import { connect } from 'node:net';

const PROBE_TIMEOUT_MS = 800;

/** True when a Claude Room office answers /health on this port. */
export const health = (port: number): Promise<boolean> =>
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
          resolve(body.includes('"claude-room"'));
        });
      },
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
    req.end();
  });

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
