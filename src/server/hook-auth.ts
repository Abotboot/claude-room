/**
 * Mutual authentication between the permission hook and the server (approve from the screen).
 *
 * At every start the server writes a random secret, its port and its pid to server.json in the
 * room dir (0600, in a 0700 dir). The hook only trusts the server.json next to its own installed
 * script, never environment variables.
 *   1. hello: the hook sends a fresh challenge; the server answers HMAC(secret, "hello|" + c).
 *      Only then does the hook send the request body, so a squatter on the port learns nothing.
 *   2. request: HMAC(secret, "hook|" + challenge|sha256(body)) proves the hook knows the secret
 *      and pins the exact body the boss will see.
 *   3. answer: HMAC(secret, "server|" + challenge|decision|request id|sha256(body)); the hook
 *      prints a decision only if it checks out, for the very body it sent.
 * Shared by the hook bundle, so Node built-ins only.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const CHALLENGE_HEADER = 'x-claude-room-challenge';
export const PROOF_HEADER = 'x-claude-room-proof';

const HEX64 = /^[a-f0-9]{64}$/;

export const newChallenge = (): string => randomBytes(32).toString('hex');
export const newServerSecret = (): string => randomBytes(32).toString('hex');

const mac = (secret: string, text: string): string =>
  createHmac('sha256', secret).update(text).digest('hex');

export const bodyDigest = (body: string | Buffer): string =>
  createHash('sha256').update(body).digest('hex');

export const helloProof = (secret: string, challenge: string): string =>
  mac(secret, `hello|${challenge}`);

export const hookProof = (secret: string, challenge: string, bodySha: string): string =>
  mac(secret, `hook|${challenge}|${bodySha}`);

export const serverProof = (
  secret: string,
  challenge: string,
  decision: string,
  id: string,
  bodySha: string,
): string => mac(secret, `server|${challenge}|${decision}|${id}|${bodySha}`);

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
  readonly port: number;
  /** The server process; a dead pid means server.json is stale (e.g. after a crash). */
  readonly pid: number;
}

const isPort = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v > 0 && v < 65536;
const isPid = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;

/** server.json as the hook reads it: null unless secret, port and pid are all well-formed. */
export function parseServerInfo(text: string): ServerInfo | null {
  try {
    const v = JSON.parse(text) as { secret?: unknown; port?: unknown; pid?: unknown } | null;
    if (!v || typeof v.secret !== 'string' || !HEX64.test(v.secret)) return null;
    if (!isPort(v.port) || !isPid(v.pid)) return null;
    return { secret: v.secret, port: v.port, pid: v.pid };
  } catch {
    return null;
  }
}

/**
 * A message handed to the message hook: bound to the challenge of that poll, the message id,
 * the session it is for and the exact text, so nothing in between can swap or redirect it.
 */
export const inboxProof = (
  secret: string,
  challenge: string,
  id: string,
  session: string,
  textSha: string,
): string => mac(secret, `inbox|${challenge}|${id}|${session}|${textSha}`);
