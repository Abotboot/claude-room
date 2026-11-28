/**
 * Mutual authentication between the permission hook and the server (approve from the screen).
 *
 * At every start the server writes a random secret to $CLAUDE_ROOM_HOME/server.json (0600, in
 * a 0700 dir). The hook sends a fresh challenge and HMAC(secret, "hook|" + challenge); the
 * server answers a decision with HMAC(secret, "server|" + challenge|decision|request id). So
 * only a caller that knows the secret can open a request, and only the real server can make
 * the hook print a decision: anything else listening on the port gets no allow out of it.
 * Shared by the hook bundle, so Node built-ins only.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const CHALLENGE_HEADER = 'x-claude-room-challenge';
export const PROOF_HEADER = 'x-claude-room-proof';

const HEX64 = /^[a-f0-9]{64}$/;

export const newChallenge = (): string => randomBytes(32).toString('hex');
export const newServerSecret = (): string => randomBytes(32).toString('hex');

const mac = (secret: string, text: string): string =>
  createHmac('sha256', secret).update(text).digest('hex');

export const hookProof = (secret: string, challenge: string): string =>
  mac(secret, `hook|${challenge}`);

export const serverProof = (
  secret: string,
  challenge: string,
  decision: string,
  id: string,
): string => mac(secret, `server|${challenge}|${decision}|${id}`);

/** Constant-time compare of two proofs; anything malformed is simply no match. */
export function proofMatches(given: unknown, expected: string): boolean {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface ChallengeGuard {
  /** True the first time a well-formed challenge is seen; replays are refused. */
  fresh(challenge: unknown): challenge is string;
}

export function createChallengeGuard(remember = 512): ChallengeGuard {
  let seen: readonly string[] = [];
  return {
    fresh(challenge): challenge is string {
      if (typeof challenge !== 'string' || !HEX64.test(challenge)) return false;
      if (seen.includes(challenge)) return false;
      seen = [...seen.slice(-(remember - 1)), challenge];
      return true;
    },
  };
}

export interface ServerInfo {
  readonly secret: string;
  readonly port: number | null;
}

/** server.json as the hook reads it: null unless it holds a well-formed secret. */
export function parseServerInfo(text: string): ServerInfo | null {
  try {
    const v = JSON.parse(text) as { secret?: unknown; port?: unknown } | null;
    if (!v || typeof v.secret !== 'string' || !HEX64.test(v.secret)) return null;
    const port =
      typeof v.port === 'number' && Number.isInteger(v.port) && v.port > 0 && v.port < 65536
        ? v.port
        : null;
    return { secret: v.secret, port };
  } catch {
    return null;
  }
}
