/**
 * A tiny in-memory rate limiter: at most `limit` hits per `windowMs`, counted per rule.
 * The window starts at the first hit and refused hits do not count, so a flood is cut off
 * without locking real use out for longer than one window. Keys are a fixed set of rule
 * names (not client addresses), so memory never grows.
 */

export interface RateRule {
  readonly limit: number;
  readonly windowMs: number;
}

export type RateResult =
  { readonly ok: true } | { readonly ok: false; readonly retryAfterMs: number };

export interface RateLimiter {
  take(key: string): RateResult;
}

interface Window {
  readonly start: number;
  readonly count: number;
}

const OK: RateResult = { ok: true };

export function createRateLimiter(
  rules: Readonly<Record<string, RateRule>>,
  now: () => number,
): RateLimiter {
  for (const [key, r] of Object.entries(rules)) {
    if (!(r.limit >= 1 && r.windowMs >= 1)) throw new Error(`bad rate rule for ${key}`);
  }
  let windows: Readonly<Record<string, Window>> = {};

  return {
    take(key) {
      const rule = rules[key];
      if (!rule) return OK;
      const t = now();
      const current = windows[key];
      const fresh = !current || t - current.start >= rule.windowMs;
      if (fresh) {
        windows = { ...windows, [key]: { start: t, count: 1 } };
        return OK;
      }
      if (current.count >= rule.limit) {
        return { ok: false, retryAfterMs: current.start + rule.windowMs - t };
      }
      windows = { ...windows, [key]: { ...current, count: current.count + 1 } };
      return OK;
    },
  };
}
