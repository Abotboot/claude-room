import { describe, expect, it } from 'vitest';
import type { GithubData } from '../src/server/github/collect';
import {
  GithubAuthFailed,
  GithubFailed,
  GithubRateLimited,
  GithubUnavailable,
  NO_GH,
  NOT_LOGGED_IN,
} from '../src/server/github/errors';
import {
  backoffMs,
  createGithubPoller,
  MAX_BACKOFF_MS,
  POLL_MS,
  UNAVAILABLE_RETRY_MS,
} from '../src/server/github/poller';
import type { GithubSource } from '../src/server/github/source';
import type { GithubView } from '../src/shared/github';
import { fakeClock } from './helpers/github-fakes';

const DATA: GithubData = { prs: [], reviews: [], notifications: null, desks: [] };

/** A source that answers from a queue of results (data or an error to throw). */
function scripted(results: (GithubData | Error)[]): GithubSource & { calls: number } {
  const source = {
    calls: 0,
    load() {
      source.calls += 1;
      const next = results.shift() ?? DATA;
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    },
  };
  return source;
}

function setup(results: (GithubData | Error)[]) {
  const clock = fakeClock();
  const source = scripted(results);
  const views: GithubView[] = [];
  const poller = createGithubPoller({
    source,
    clock,
    cwds: () => ['/work'],
    onUpdate: (v) => views.push(v),
  });
  return { clock, source, views, poller };
}

describe('github poller', () => {
  it('polls only while a page is open, every 3 minutes', async () => {
    const { clock, source, poller, views } = setup([]);
    await clock.advance(POLL_MS * 3);
    expect(source.calls).toBe(0);
    expect(poller.view().state).toBe('loading');

    poller.setViewers(1);
    await clock.advance(0);
    expect(source.calls).toBe(1);
    expect(views.at(-1)?.state).toBe('ready');
    await clock.advance(POLL_MS - 1);
    expect(source.calls).toBe(1);
    await clock.advance(1);
    expect(source.calls).toBe(2);

    poller.setViewers(0);
    await clock.advance(POLL_MS * 5);
    expect(source.calls).toBe(2);
    expect(clock.pending()).toBe(0);
  });

  it('does not poll again early when a page reopens', async () => {
    const { clock, source, poller } = setup([]);
    poller.setViewers(1);
    await clock.advance(0);
    poller.setViewers(0);
    await clock.advance(60_000);
    poller.setViewers(1);
    await clock.advance(0);
    expect(source.calls).toBe(1);
    await clock.advance(POLL_MS - 60_000);
    expect(source.calls).toBe(2);
  });

  it('backs off on errors and keeps the last data', async () => {
    const { clock, source, poller } = setup([DATA, new GithubFailed('x'), new GithubFailed('y')]);
    poller.setViewers(1);
    await clock.advance(0);
    await clock.advance(POLL_MS);
    expect(source.calls).toBe(2);
    expect(poller.view().state).toBe('ready');
    expect(poller.view().message).toMatch(/Could not reach GitHub/);
    await clock.advance(backoffMs(1, POLL_MS) - 1);
    expect(source.calls).toBe(2);
    await clock.advance(1);
    expect(source.calls).toBe(3);
    await clock.advance(backoffMs(2, POLL_MS));
    expect(source.calls).toBe(4);
    expect(poller.view().message).toBeNull();
  });

  it('caps the backoff', () => {
    expect(backoffMs(1, POLL_MS)).toBe(POLL_MS * 2);
    expect(backoffMs(20, POLL_MS)).toBe(MAX_BACKOFF_MS);
  });

  it('waits for the rate limit to reset', async () => {
    const clock0 = fakeClock().now();
    const reset = clock0 + 40 * 60_000;
    const { clock, source, poller } = setup([new GithubRateLimited(reset)]);
    poller.setViewers(1);
    await clock.advance(0);
    expect(poller.view().state).toBe('loading');
    expect(poller.view().message).toMatch(/slow down/);
    await clock.advance(40 * 60_000 - 1);
    expect(source.calls).toBe(1);
    await clock.advance(1);
    expect(source.calls).toBe(2);
  });

  it('reports a missing gh once and checks again only rarely', async () => {
    const { clock, source, poller, views } = setup([
      new GithubUnavailable(NO_GH),
      new GithubUnavailable(NO_GH),
    ]);
    poller.setViewers(1);
    await clock.advance(0);
    expect(poller.view()).toMatchObject({ state: 'unavailable', message: NO_GH });
    await clock.advance(UNAVAILABLE_RETRY_MS - 1);
    expect(source.calls).toBe(1);
    await clock.advance(1);
    expect(source.calls).toBe(2);
    expect(views.every((v) => v.prs.length === 0)).toBe(true);
  });

  it('asks for a new login when GitHub refuses the token, not a network retry', async () => {
    const { clock, source, poller } = setup([
      new GithubAuthFailed('GitHub refused the gh login'),
      DATA,
    ]);
    poller.setViewers(1);
    await clock.advance(0);
    expect(poller.view()).toMatchObject({ state: 'unavailable', message: NOT_LOGGED_IN });
    await clock.advance(UNAVAILABLE_RETRY_MS);
    expect(source.calls).toBe(2);
    expect(poller.view().state).toBe('ready');
  });

  it('stops for good', async () => {
    const { clock, source, poller } = setup([]);
    poller.setViewers(1);
    poller.stop();
    await clock.advance(POLL_MS * 2);
    expect(source.calls).toBe(0);
  });
});
