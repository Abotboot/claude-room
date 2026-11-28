import { describe, expect, it } from 'vitest';
import {
  createChallengeGuard,
  hookProof,
  newChallenge,
  parseServerInfo,
  proofMatches,
  serverProof,
} from '../src/server/hook-auth';

const SECRET = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);

describe('hook <-> server mutual authentication', () => {
  it('makes fresh 32-byte challenges', () => {
    const c = newChallenge();
    expect(c).toMatch(/^[a-f0-9]{64}$/);
    expect(newChallenge()).not.toBe(c);
  });

  it('proves the hook knows the secret, bound to its challenge', () => {
    const c = newChallenge();
    const p = hookProof(SECRET, c);
    expect(p).toMatch(/^[a-f0-9]{64}$/);
    expect(proofMatches(p, hookProof(SECRET, c))).toBe(true);
    expect(proofMatches(p, hookProof(OTHER, c))).toBe(false);
    expect(proofMatches(p, hookProof(SECRET, newChallenge()))).toBe(false);
  });

  it('binds the server answer to the challenge, the decision and the request id', () => {
    const c = newChallenge();
    const id = 'c'.repeat(32);
    const p = serverProof(SECRET, c, 'allow', id);
    expect(proofMatches(p, serverProof(SECRET, c, 'allow', id))).toBe(true);
    expect(proofMatches(p, serverProof(SECRET, c, 'deny', id))).toBe(false);
    expect(proofMatches(p, serverProof(SECRET, c, 'allow', 'd'.repeat(32)))).toBe(false);
    expect(proofMatches(p, serverProof(OTHER, c, 'allow', id))).toBe(false);
    // A hook proof can never pass for a server answer (different purpose tags).
    expect(proofMatches(hookProof(SECRET, c), serverProof(SECRET, c, 'allow', id))).toBe(false);
  });

  it('compares proofs safely whatever they look like', () => {
    expect(proofMatches(undefined, 'a')).toBe(false);
    expect(proofMatches('short', hookProof(SECRET, 'x'))).toBe(false);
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

  it('reads server.json defensively', () => {
    expect(parseServerInfo(JSON.stringify({ secret: SECRET, port: 4799 }))).toEqual({
      secret: SECRET,
      port: 4799,
    });
    expect(parseServerInfo(JSON.stringify({ secret: SECRET }))).toEqual({
      secret: SECRET,
      port: null,
    });
    expect(parseServerInfo('not json')).toBeNull();
    expect(parseServerInfo(JSON.stringify({ secret: 'short' }))).toBeNull();
    expect(parseServerInfo(JSON.stringify({ secret: SECRET, port: 99999 }))?.port).toBeNull();
    expect(parseServerInfo('null')).toBeNull();
  });
});
