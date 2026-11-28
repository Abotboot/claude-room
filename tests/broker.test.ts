import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApprovalBroker, MAX_PENDING } from '../src/server/approvals';
import {
  isBootstrapAllowed,
  isLocalHost,
  isSameOrigin,
  newToken,
  tokenMatches,
} from '../src/server/guards';

const item = (agentId = 'sess-1') => ({
  agentId,
  tool: 'Bash',
  detail: 'npm test',
  truncated: false,
});

describe('approval broker', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const make = (onChange = vi.fn()) =>
    createApprovalBroker({ timeoutMs: 1_000, now: () => 42, onChange });

  it('opens a pending request with a random id and lists it', () => {
    const onChange = vi.fn();
    const b = make(onChange);
    const req = b.open(item());
    expect(req?.id).toMatch(/^[a-f0-9]{32}$/);
    expect(b.list()).toEqual([
      {
        id: req?.id,
        agentId: 'sess-1',
        tool: 'Bash',
        detail: 'npm test',
        truncated: false,
        createdAt: 42,
      },
    ]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(b.open(item())?.id).not.toBe(req?.id);
  });

  it('resolves with the decision exactly once (no replay)', async () => {
    const b = make();
    const req = b.open(item());
    if (!req) throw new Error('no request');
    expect(b.decide(req.id, 'deny')?.agentId).toBe('sess-1');
    await expect(req.wait).resolves.toBe('deny');
    expect(b.decide(req.id, 'allow')).toBeNull();
    expect(b.list()).toEqual([]);
  });

  it('rejects decisions for unknown ids', () => {
    expect(make().decide('f'.repeat(32), 'allow')).toBeNull();
  });

  it('times out with null so Claude falls back to the terminal', async () => {
    const b = make();
    const req = b.open(item());
    vi.advanceTimersByTime(1_001);
    await expect(req?.wait).resolves.toBeNull();
    expect(b.list()).toEqual([]);
    expect(b.decide(req?.id ?? '', 'allow')).toBeNull();
  });

  it('cancels when the hook goes away', async () => {
    const b = make();
    const req = b.open(item());
    req?.cancel();
    req?.cancel();
    await expect(req?.wait).resolves.toBeNull();
    expect(b.list()).toEqual([]);
  });

  it('drops requests whose agent is no longer waiting for the boss', async () => {
    const b = make();
    const a = b.open(item('a'));
    const c = b.open(item('c'));
    b.keepOnly(new Set(['c']));
    await expect(a?.wait).resolves.toBeNull();
    expect(b.list().map((x) => x.id)).toEqual([c?.id]);
  });

  it('caps the number of pending requests', () => {
    const b = make();
    for (let i = 0; i < MAX_PENDING; i++) expect(b.open(item(`a${i}`))).not.toBeNull();
    expect(b.open(item('one-too-many'))).toBeNull();
  });

  it('closes everything on shutdown', async () => {
    const b = make();
    const req = b.open(item());
    b.closeAll();
    await expect(req?.wait).resolves.toBeNull();
  });
});

describe('guards', () => {
  it('accepts only loopback hosts', () => {
    expect(isLocalHost('127.0.0.1:4777')).toBe(true);
    expect(isLocalHost('localhost')).toBe(true);
    expect(isLocalHost('[::1]:80')).toBe(true);
    expect(isLocalHost('evil.com')).toBe(false);
    expect(isLocalHost(undefined)).toBe(false);
  });

  it('checks same origin against the Host header', () => {
    expect(isSameOrigin('http://localhost:4777', 'localhost:4777')).toBe(true);
    expect(isSameOrigin('http://127.0.0.1:4777', 'localhost:4777')).toBe(false);
    expect(isSameOrigin('https://evil.com', 'localhost:4777')).toBe(false);
    expect(isSameOrigin('http://localhost:4777', 'evil.com')).toBe(false);
    expect(isSameOrigin(undefined, 'localhost:4777')).toBe(false);
  });

  it('only hands out the token to same-origin page loads', () => {
    const host = 'localhost:4777';
    const same = { 'sec-fetch-site': 'same-origin' };
    expect(isBootstrapAllowed({ host })).toBe(false);
    expect(isBootstrapAllowed({ host, 'sec-fetch-site': 'none' })).toBe(false);
    expect(isBootstrapAllowed({ host, ...same })).toBe(true);
    expect(isBootstrapAllowed({ host, 'sec-fetch-site': 'cross-site' })).toBe(false);
    expect(isBootstrapAllowed({ host, origin: 'http://localhost:4777', ...same })).toBe(true);
    expect(isBootstrapAllowed({ host, origin: 'https://evil.com', ...same })).toBe(false);
    expect(isBootstrapAllowed({ host: 'evil.com' })).toBe(false);
  });

  it('makes 32-byte tokens and compares them in constant time', () => {
    const t = newToken();
    expect(t).toMatch(/^[a-f0-9]{64}$/);
    expect(newToken()).not.toBe(t);
    expect(tokenMatches(t, t)).toBe(true);
    expect(tokenMatches(t, newToken())).toBe(false);
    expect(tokenMatches(t, 'short')).toBe(false);
    expect(tokenMatches(t, undefined)).toBe(false);
    expect(tokenMatches(t, [t, t])).toBe(false);
  });
});
