/**
 * Polls GitHub every 3 minutes, but only while at least one page is open. Errors back off
 * (doubling, up to 30 minutes), a rate limit waits until GitHub says so, and a missing or
 * logged-out gh is reported once and checked again only rarely.
 */
import { githubOff, type GithubView } from '../../shared/github';
import type { GithubData } from './collect';
import { GithubAuthFailed, GithubRateLimited, GithubUnavailable, NOT_LOGGED_IN } from './errors';
import type { GithubSource } from './source';

export const POLL_MS = 3 * 60_000;
export const MAX_BACKOFF_MS = 30 * 60_000;
export const MAX_RATE_WAIT_MS = 60 * 60_000;
/** gh missing or logged out: look again this often, in case it was fixed. */
export const UNAVAILABLE_RETRY_MS = 10 * 60_000;

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const realClock: Clock = {
  now: Date.now,
  setTimeout: (fn, ms) => {
    const t = setTimeout(fn, ms);
    t.unref();
    return t;
  },
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export interface GithubPoller {
  /** How many pages are open; polling runs only while this is above zero. */
  setViewers(count: number): void;
  view(): GithubView;
  stop(): void;
}

export interface PollerOptions {
  readonly source: GithubSource;
  /** The agents' folders right now. */
  readonly cwds: () => readonly string[];
  readonly onUpdate: (view: GithubView) => void;
  readonly clock?: Clock;
  readonly intervalMs?: number;
}

/** How long to wait after a failure, given how many failed in a row. */
export function backoffMs(failures: number, intervalMs: number): number {
  return Math.min(intervalMs * 2 ** Math.max(0, failures), MAX_BACKOFF_MS);
}

const ready = (data: GithubData, at: number, message: string | null): GithubView => ({
  state: 'ready',
  message,
  updatedAt: at,
  ...data,
});

export function createGithubPoller(opts: PollerOptions): GithubPoller {
  const clock = opts.clock ?? realClock;
  const interval = opts.intervalMs ?? POLL_MS;
  let current: GithubView = { ...githubOff(), state: 'loading' };
  let viewers = 0;
  let failures = 0;
  let dueAt = 0;
  let timer: unknown = null;
  let running = false;
  let stopped = false;

  const set = (next: GithubView) => {
    current = next;
    opts.onUpdate(next);
  };

  const schedule = () => {
    if (timer !== null) clock.clearTimeout(timer);
    timer = null;
    if (stopped || viewers === 0 || running) return;
    timer = clock.setTimeout(() => void poll(), Math.max(0, dueAt - clock.now()));
  };

  const failed = (err: unknown) => {
    const now = clock.now();
    // A refused token (revoked or expired) needs a new login, not a network retry.
    if (err instanceof GithubUnavailable || err instanceof GithubAuthFailed) {
      dueAt = now + UNAVAILABLE_RETRY_MS;
      const message = err instanceof GithubAuthFailed ? NOT_LOGGED_IN : err.message;
      return set({ ...githubOff(), state: 'unavailable', message });
    }
    failures += 1;
    const wait =
      err instanceof GithubRateLimited
        ? Math.min(Math.max(err.resetAt - now, interval), MAX_RATE_WAIT_MS)
        : backoffMs(failures, interval);
    dueAt = now + wait;
    const why =
      err instanceof GithubRateLimited ? 'GitHub asked us to slow down' : 'Could not reach GitHub';
    const message = `${why}. Trying again in ${Math.round(wait / 60_000)} min.`;
    // Keep what we had: a short outage should not empty the card.
    set(
      current.state === 'ready'
        ? { ...current, message }
        : { ...githubOff(), state: 'loading', message },
    );
  };

  async function poll(): Promise<void> {
    timer = null;
    if (stopped || running) return;
    running = true;
    try {
      const data = await opts.source.load(opts.cwds());
      failures = 0;
      dueAt = clock.now() + interval;
      if (!stopped) set(ready(data, clock.now(), null));
    } catch (err) {
      if (!stopped) failed(err);
    } finally {
      running = false;
      schedule();
    }
  }

  return {
    setViewers(count) {
      const was = viewers;
      viewers = Math.max(0, count);
      if (viewers === 0) {
        if (timer !== null) clock.clearTimeout(timer);
        timer = null;
      } else if (was === 0) schedule();
    },
    view: () => current,
    stop() {
      stopped = true;
      if (timer !== null) clock.clearTimeout(timer);
      timer = null;
    },
  };
}
