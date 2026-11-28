import { describe, expect, it } from 'vitest';
import { createRateLimiter } from '../src/server/rate-limit';

const clock = (start = 1_000) => {
  let t = start;
  return { now: () => t, advance: (ms: number) => void (t += ms) };
};

describe('rate limiter', () => {
  it('lets up to the limit through in a window, then refuses with a retry delay', () => {
    const c = clock();
    const limiter = createRateLimiter({ hits: { limit: 3, windowMs: 1_000 } }, c.now);
    expect(limiter.take('hits')).toEqual({ ok: true });
    expect(limiter.take('hits')).toEqual({ ok: true });
    c.advance(400);
    expect(limiter.take('hits')).toEqual({ ok: true });
    expect(limiter.take('hits')).toEqual({ ok: false, retryAfterMs: 600 });
  });

  it('opens again once the window has passed', () => {
    const c = clock();
    const limiter = createRateLimiter({ hits: { limit: 1, windowMs: 1_000 } }, c.now);
    expect(limiter.take('hits').ok).toBe(true);
    expect(limiter.take('hits').ok).toBe(false);
    c.advance(1_000);
    expect(limiter.take('hits').ok).toBe(true);
  });

  it('counts each rule on its own', () => {
    const c = clock();
    const limiter = createRateLimiter(
      { a: { limit: 1, windowMs: 1_000 }, b: { limit: 1, windowMs: 1_000 } },
      c.now,
    );
    expect(limiter.take('a').ok).toBe(true);
    expect(limiter.take('a').ok).toBe(false);
    expect(limiter.take('b').ok).toBe(true);
  });

  it('refusals do not extend the window', () => {
    const c = clock();
    const limiter = createRateLimiter({ hits: { limit: 1, windowMs: 1_000 } }, c.now);
    limiter.take('hits');
    for (let i = 0; i < 10; i++) limiter.take('hits');
    c.advance(1_000);
    expect(limiter.take('hits').ok).toBe(true);
  });

  it('lets keys without a rule through', () => {
    const limiter = createRateLimiter({}, () => 0);
    expect(limiter.take('other')).toEqual({ ok: true });
  });

  it('rejects nonsensical rules', () => {
    expect(() => createRateLimiter({ x: { limit: 0, windowMs: 1 } }, () => 0)).toThrow();
    expect(() => createRateLimiter({ x: { limit: 1, windowMs: 0 } }, () => 0)).toThrow();
  });
});
