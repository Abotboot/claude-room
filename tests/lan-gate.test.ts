import { describe, expect, it } from 'vitest';
import {
  createLanGate,
  isLoopbackAddress,
  lanRouteAllowed,
  newAccessToken,
  readCookie,
  sameOrigin,
  SESSION_COOKIE,
  sessionCookie,
} from '../src/server/lan-gate';

describe('loopback detection', () => {
  it.each([
    ['127.0.0.1', true],
    ['127.8.9.1', true],
    ['::1', true],
    ['::ffff:127.0.0.1', true],
    ['192.168.1.5', false],
    ['::ffff:192.168.1.5', false],
    ['10.0.0.2', false],
    ['fe80::1', false],
    [undefined, false],
    ['', false],
  ])('%s -> %s', (addr, want) => {
    expect(isLoopbackAddress(addr)).toBe(want);
  });
});

describe('cookies', () => {
  it('reads one cookie by name', () => {
    expect(readCookie(`a=1; ${SESSION_COOKIE}=abc_-9; b=2`, SESSION_COOKIE)).toBe('abc_-9');
    expect(readCookie('a=1', SESSION_COOKIE)).toBeNull();
    expect(readCookie(undefined, SESSION_COOKIE)).toBeNull();
    expect(readCookie(`${SESSION_COOKIE}=`, SESSION_COOKIE)).toBeNull();
  });

  it('ignores oversized cookie headers', () => {
    expect(readCookie(`${SESSION_COOKIE}=${'a'.repeat(5000)}`, SESSION_COOKIE)).toBeNull();
  });

  it('builds an HttpOnly SameSite=Strict session cookie', () => {
    const c = sessionCookie('s1', 3600);
    expect(c).toContain(`${SESSION_COOKIE}=s1`);
    expect(c).toContain('HttpOnly');
    expect(c).toContain('SameSite=Strict');
    expect(c).toContain('Path=/');
    expect(c).toContain('Max-Age=3600');
  });
});

describe('access tokens', () => {
  it('are random and URL-safe', () => {
    const a = newAccessToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{22,}$/);
    expect(newAccessToken()).not.toBe(a);
  });
});

const TOKEN = 'test-token-0123456789';

describe('lan gate', () => {
  const clock = (start = 0) => {
    let t = start;
    return { now: () => t, advance: (ms: number) => void (t += ms) };
  };

  it('trades the token for a session exactly once', () => {
    const gate = createLanGate({ token: TOKEN });
    const session = gate.exchange(TOKEN);
    expect(session).toBeTruthy();
    expect(gate.isValid(session)).toBe(true);
    expect(gate.exchange(TOKEN)).toBeNull();
  });

  it('rejects wrong, empty and missing tokens', () => {
    const gate = createLanGate({ token: TOKEN });
    expect(gate.exchange('nope')).toBeNull();
    expect(gate.exchange('')).toBeNull();
    expect(gate.exchange(null)).toBeNull();
    expect(gate.exchange(TOKEN)).toBeTruthy();
  });

  it('locks the door after too many wrong tokens', () => {
    const gate = createLanGate({ token: TOKEN, maxFailures: 3 });
    for (let i = 0; i < 3; i++) expect(gate.exchange('bad')).toBeNull();
    expect(gate.exchange(TOKEN)).toBeNull();
  });

  it('does not accept unknown or empty sessions', () => {
    const gate = createLanGate({ token: TOKEN });
    expect(gate.isValid(null)).toBe(false);
    expect(gate.isValid('')).toBe(false);
    expect(gate.isValid('made-up')).toBe(false);
  });

  it('expires sessions after their lifetime', () => {
    const c = clock();
    const gate = createLanGate({ token: TOKEN, now: c.now, sessionTtlMs: 1000 });
    const s = gate.exchange(TOKEN);
    c.advance(999);
    expect(gate.isValid(s)).toBe(true);
    c.advance(2);
    expect(gate.isValid(s)).toBe(false);
  });

  it('refuses to start without a real token', () => {
    expect(() => createLanGate({ token: 'short' })).toThrow(/token/);
  });
});

describe('lan routes', () => {
  it('lets phones read the office and nothing else', () => {
    expect(lanRouteAllowed('GET', '/')).toBe(true);
    expect(lanRouteAllowed('GET', '/assets/app.js')).toBe(true);
    expect(lanRouteAllowed('GET', '/?phone=1')).toBe(true);
    expect(lanRouteAllowed('GET', '/api/state')).toBe(true);
    expect(lanRouteAllowed('GET', '/api/config')).toBe(true);
    expect(lanRouteAllowed('GET', '/health')).toBe(true);
  });

  it('keeps writes, approvals and raw history off for phones', () => {
    expect(lanRouteAllowed('POST', '/event')).toBe(false);
    expect(lanRouteAllowed('PUT', '/api/config')).toBe(false);
    expect(lanRouteAllowed('POST', '/api/approve')).toBe(false);
    expect(lanRouteAllowed('GET', '/api/approve')).toBe(false);
    expect(lanRouteAllowed('GET', '/api/events')).toBe(false);
    expect(lanRouteAllowed('GET', '/api/events?from=0')).toBe(false);
    expect(lanRouteAllowed('GET', '/api/employee')).toBe(false);
  });

  it('never lets a phone read GitHub in the office', () => {
    expect(lanRouteAllowed('GET', '/api/github')).toBe(false);
    expect(lanRouteAllowed('GET', '/api/github?x=1')).toBe(false);
  });
});

describe('same origin', () => {
  it('accepts a missing origin or one matching the host', () => {
    expect(sameOrigin(undefined, '192.168.1.5:4777')).toBe(true);
    expect(sameOrigin('http://192.168.1.5:4777', '192.168.1.5:4777')).toBe(true);
    expect(sameOrigin('http://evil.example', '192.168.1.5:4777')).toBe(false);
    expect(sameOrigin('http://192.168.1.5:4777', undefined)).toBe(false);
  });
});
