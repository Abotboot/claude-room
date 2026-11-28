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
    expect(req?.nonce).toMatch(/^[a-f0-9]{32}$/);
    expect(req?.nonce).not.toBe(req?.id);
    expect(b.list()).toEqual([
      {
        id: req?.id,
        nonce: req?.nonce,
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

  it('finds a pending request only with its own nonce', () => {
    const b = make();
    const a = b.open(item());
    const c = b.open(item());
    if (!a || !c) throw new Error('no request');
    expect(b.find(a.id, a.nonce)).toMatchObject({
      ok: true,
      item: expect.objectContaining({ id: a.id }),
    });
    expect(b.find(a.id, c.nonce)).toEqual({ ok: false, why: 'bad-nonce' });
    expect(b.find(a.id, 'short')).toEqual({ ok: false, why: 'bad-nonce' });
    expect(b.find('f'.repeat(32), a.nonce)).toEqual({ ok: false, why: 'not-pending' });
  });

  it('reports every end without a click, with the reason', async () => {
    const onEnd = vi.fn();
    const b = createApprovalBroker({ timeoutMs: 1_000, now: () => 42, onChange: vi.fn(), onEnd });
    const timedOut = b.open(item('t'));
    const gone = b.open(item('g'));
    b.open(item('m'));
    const decided = b.open(item('d'));
    const shut = b.open(item('s'));
    gone?.cancel();
    b.keepOnly(new Set(['t', 'd', 's']));
    b.decide(decided?.id ?? '', 'allow');
    vi.advanceTimersByTime(1_001);
    const late = b.open(item('late'));
    b.closeAll();
    await Promise.all([timedOut?.wait, shut?.wait, late?.wait]);
    const calls = onEnd.mock.calls.map(([it, outcome, reason]) => [it.agentId, outcome, reason]);
    expect(calls).toEqual([
      ['g', 'cancel', 'hook-gone'],
      ['m', 'cancel', 'agent-moved-on'],
      ['t', 'timeout', undefined],
      ['s', 'timeout', undefined],
      ['late', 'cancel', 'shutdown'],
    ]);
  });

  it('ends only the request that matches a finished tool, oldest first', async () => {
    const b = make();
    const a = b.open(item(), { matchKey: 'k1' });
    const c = b.open(item(), { matchKey: 'k2' });
    const d = b.open(item(), { matchKey: 'k1' });
    expect(b.cancelMatching('sess-1', 'k1')?.id).toBe(a?.id);
    await expect(a?.wait).resolves.toBeNull();
    expect(b.list().map((x) => x.id)).toEqual([c?.id, d?.id]);
    expect(b.cancelMatching('other', 'k2')).toBeNull();
    expect(b.cancelMatching('sess-1', 'nope')).toBeNull();
  });

  it('keeps the ask event of a waiting request so the agent can stay in the queue', () => {
    const b = make();
    expect(b.askFor('sess-1')).toBeNull();
    const ask = { kind: 'needs_boss' } as never;
    b.open(item(), { ask });
    b.open(item('other'));
    expect(b.askFor('sess-1')).toBe(ask);
    expect(b.askFor('other')).toBeNull();
  });

  it('remembers recently ended requests, so a late click can be told apart', () => {
    const b = make();
    const req = b.open(item());
    if (!req) throw new Error('no request');
    vi.advanceTimersByTime(1_001);
    expect(b.find(req.id, req.nonce)).toEqual({
      ok: false,
      why: 'ended',
      item: expect.objectContaining({ id: req.id }),
      ending: 'timeout',
    });
    // Without its own nonce an ended request is just unknown.
    expect(b.find(req.id, 'f'.repeat(32))).toEqual({ ok: false, why: 'not-pending' });
  });

  it('reports whether the hook is still connected', () => {
    let alive = true;
    const b = make();
    const req = b.open(item(), { alive: () => alive });
    if (!req) throw new Error('no request');
    expect(b.find(req.id, req.nonce)).toMatchObject({ ok: true, alive: true });
    alive = false;
    expect(b.find(req.id, req.nonce)).toMatchObject({ ok: true, alive: false });
  });

  it('carries audit extras to onEnd without putting them in the list', async () => {
    const onEnd = vi.fn();
    const b = createApprovalBroker({ timeoutMs: 10, now: () => 1, onChange: vi.fn(), onEnd });
    const req = b.open(item(), { audit: { inputSha256: 'a'.repeat(64), inputLength: 9 } });
    expect(b.list()[0]).not.toHaveProperty('inputSha256');
    vi.advanceTimersByTime(11);
    await req?.wait;
    expect(onEnd).toHaveBeenCalledWith(
      expect.objectContaining({ id: req?.id }),
      'timeout',
      undefined,
      { inputSha256: 'a'.repeat(64), inputLength: 9 },
    );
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
    const same = { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'empty' };
    expect(isBootstrapAllowed({ host })).toBe(false);
    expect(isBootstrapAllowed({ host, 'sec-fetch-site': 'none' })).toBe(false);
    expect(isBootstrapAllowed({ host, ...same })).toBe(true);
    expect(isBootstrapAllowed({ host, 'sec-fetch-site': 'cross-site' })).toBe(false);
    expect(isBootstrapAllowed({ host, origin: 'http://localhost:4777', ...same })).toBe(true);
    expect(isBootstrapAllowed({ host, origin: 'https://evil.com', ...same })).toBe(false);
    expect(isBootstrapAllowed({ host: 'evil.com' })).toBe(false);
    // From a frame or iframe: never, even same-origin.
    expect(isBootstrapAllowed({ host, ...same, 'sec-fetch-dest': 'iframe' })).toBe(false);
    expect(isBootstrapAllowed({ host, ...same, 'sec-fetch-dest': 'frame' })).toBe(false);
    expect(isBootstrapAllowed({ host, 'sec-fetch-site': 'same-origin' })).toBe(false);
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
