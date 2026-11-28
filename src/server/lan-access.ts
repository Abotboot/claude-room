import type { IncomingMessage, ServerResponse } from 'node:http';
import { isLocalHost, isSameOriginOrNone, send } from './http';
import {
  createLanGate,
  isLoopbackAddress,
  lanRouteAllowed,
  LOGIN_PATH,
  readCookie,
  sameOrigin,
  SESSION_COOKIE,
  sessionCookie,
} from './lan-gate';

/** Who is looking: the computer itself, or a phone on the same Wi-Fi (always private). */
export type Viewer = 'local' | 'phone';

export interface LanOptions {
  /** One-time access token printed (with a QR code) by `claude-room --lan`. */
  readonly token: string;
  /** Which socket addresses count as this computer. Defaults to 127.0.0.0/8 and ::1. */
  readonly isLoopback?: (addr: string | undefined) => boolean;
  readonly now?: () => number;
}

export interface LanAccess {
  /** Lets the request through as a viewer, or answers it (login, 401, 403) and returns null. */
  http(req: IncomingMessage, res: ServerResponse): Viewer | null;
  /** The viewer for a websocket upgrade, or null to refuse it. */
  upgrade(req: IncomingMessage): Viewer | null;
}

const SCAN_AGAIN = 'Claude Room: scan the QR code shown in the terminal (claude-room --lan).';

const text = (res: ServerResponse, status: number, body: string) =>
  void res
    .writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
    .end(body);

const tokenFrom = (url: string): string | null => {
  try {
    return new URL(url, 'http://phone').searchParams.get('token');
  } catch {
    return null;
  }
};

/** Without LAN options only local host names are served, exactly as before. */
export function createLanAccess(opts: LanOptions | null): LanAccess {
  if (!opts) {
    return {
      http(req, res) {
        if (isLocalHost(req)) return 'local';
        send(res, 403, { error: 'forbidden host' });
        return null;
      },
      upgrade: (req) => (isLocalHost(req) && isSameOriginOrNone(req) ? 'local' : null),
    };
  }
  const gate = createLanGate({ token: opts.token, now: opts.now });
  const loopback = opts.isLoopback ?? isLoopbackAddress;
  const isPhone = (req: IncomingMessage) => !loopback(req.socket.remoteAddress);
  const signedIn = (req: IncomingMessage) =>
    gate.isValid(readCookie(req.headers.cookie, SESSION_COOKIE));

  const login = (req: IncomingMessage, res: ServerResponse) => {
    const session = req.method === 'GET' ? gate.exchange(tokenFrom(req.url ?? '')) : null;
    if (!session) return text(res, 403, `${SCAN_AGAIN} This link was already used or is wrong.`);
    res
      .writeHead(302, {
        location: '/?phone=1',
        'set-cookie': sessionCookie(session, Math.floor(gate.sessionTtlMs / 1000)),
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
      })
      .end();
  };

  return {
    http(req, res) {
      if (!isPhone(req)) {
        if (isLocalHost(req)) return 'local';
        send(res, 403, { error: 'forbidden host' });
        return null;
      }
      const url = req.url ?? '/';
      if (url.split('?')[0] === LOGIN_PATH) {
        login(req, res);
        return null;
      }
      if (!signedIn(req)) {
        text(res, 401, SCAN_AGAIN);
        return null;
      }
      if (!lanRouteAllowed(req.method, url)) {
        send(res, 403, { error: 'read-only on the phone view' });
        return null;
      }
      return 'phone';
    },
    upgrade(req) {
      if (!isPhone(req)) return isLocalHost(req) && isSameOriginOrNone(req) ? 'local' : null;
      return signedIn(req) && sameOrigin(req.headers.origin, req.headers.host) ? 'phone' : null;
    },
  };
}
