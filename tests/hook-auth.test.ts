import { describe, expect, it } from 'vitest';
import {
  bodyDigest,
  createChallengeGuard,
  helloProof,
  hookProof,
  newChallenge,
  parseServerInfo,
  proofMatches,
  serverProof,
} from '../src/server/hook-auth';

const SECRET = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);
const BODY = bodyDigest('{"tool_name":"Bash","tool_input":{"command":"ls"}}');
const OTHER_BODY = bodyDigest('{"tool_name":"Bash","tool_input":{"command":"rm -rf /"}}');

describe('hook <-> server mutual authentication', () => {
  it('makes fresh 32-byte challenges and sha256 body digests', () => {
    const c = newChallenge();
    expect(c).toMatch(/^[a-f0-9]{64}$/);
    expect(newChallenge()).not.toBe(c);
    expect(BODY).toMatch(/^[a-f0-9]{64}$/);
    expect(BODY).not.toBe(OTHER_BODY);
  });

  it('lets the server prove itself before the hook sends anything', () => {
    const c = newChallenge();
    const p = helloProof(SECRET, c);
    expect(proofMatches(p, helloProof(SECRET, c))).toBe(true);
    expect(proofMatches(p, helloProof(OTHER, c))).toBe(false);
    expect(proofMatches(p, helloProof(SECRET, newChallenge()))).toBe(false);
  });

  it('proves the hook knows the secret, bound to its challenge and the exact body', () => {
    const c = newChallenge();
    const p = hookProof(SECRET, c, BODY);
    expect(p).toMatch(/^[a-f0-9]{64}$/);
    expect(proofMatches(p, hookProof(SECRET, c, BODY))).toBe(true);
    expect(proofMatches(p, hookProof(OTHER, c, BODY))).toBe(false);
    expect(proofMatches(p, hookProof(SECRET, newChallenge(), BODY))).toBe(false);
    expect(proofMatches(p, hookProof(SECRET, c, OTHER_BODY))).toBe(false);
  });

  it('binds the server answer to the challenge, decision, request id and body', () => {
    const c = newChallenge();
    const id = 'c'.repeat(32);
    const p = serverProof(SECRET, c, 'allow', id, BODY);
    expect(proofMatches(p, serverProof(SECRET, c, 'allow', id, BODY))).toBe(true);
    expect(proofMatches(p, serverProof(SECRET, c, 'deny', id, BODY))).toBe(false);
    expect(proofMatches(p, serverProof(SECRET, c, 'allow', 'd'.repeat(32), BODY))).toBe(false);
    expect(proofMatches(p, serverProof(SECRET, c, 'allow', id, OTHER_BODY))).toBe(false);
    expect(proofMatches(p, serverProof(OTHER, c, 'allow', id, BODY))).toBe(false);
    // Proofs for different purposes never pass for each other (different tags).
    expect(
      proofMatches(hookProof(SECRET, c, BODY), serverProof(SECRET, c, 'allow', id, BODY)),
    ).toBe(false);
    expect(proofMatches(helloProof(SECRET, c), hookProof(SECRET, c, BODY))).toBe(false);
  });

  it('compares proofs safely whatever they look like', () => {
    expect(proofMatches(undefined, 'a')).toBe(false);
    expect(proofMatches('short', helloProof(SECRET, 'x'))).toBe(false);
    expect(proofMatches(['a'], 'a')).toBe(false);
  });

  it('accepts each challenge once, and only well-formed ones', () => {
    const guard = createChallengeGuard(2);
    const a = newChallenge();
    expect(guard.fresh(a)).toBe(true);
    expect(guard.fresh(a)).toBe(false);
    expect(guard.fresh('nope')).toBe(false);
    expect(guard.fresh(undefined)).toBe(false);
    const b = newChallenge();
    const c = newChallenge();
    expect(guard.fresh(b)).toBe(true);
    expect(guard.fresh(c)).toBe(true);
    // Memory stays bounded: the oldest is forgotten.
    expect(guard.fresh(b)).toBe(false);
  });

  it('reads server.json defensively: secret, port and pid are all required', () => {
    const ok = { secret: SECRET, port: 4799, pid: 123 };
    expect(parseServerInfo(JSON.stringify(ok))).toEqual(ok);
    expect(parseServerInfo(JSON.stringify({ secret: SECRET, port: 4799 }))).toBeNull();
    expect(parseServerInfo(JSON.stringify({ secret: SECRET, pid: 1 }))).toBeNull();
    expect(parseServerInfo(JSON.stringify({ ...ok, port: 99999 }))).toBeNull();
    expect(parseServerInfo(JSON.stringify({ ...ok, pid: -1 }))).toBeNull();
    expect(parseServerInfo(JSON.stringify({ ...ok, secret: 'short' }))).toBeNull();
    expect(parseServerInfo('not json')).toBeNull();
    expect(parseServerInfo('null')).toBeNull();
  });
});
