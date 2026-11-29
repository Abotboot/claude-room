import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { CheckRunsSchema, rollupChecks } from '../src/server/github/api-schemas';
import { apiUrl, createGithubClient, rateLimitReset } from '../src/server/github/client';
import { GithubAuthFailed, GithubFailed, GithubRateLimited } from '../src/server/github/errors';
import { fakeGithub } from './helpers/github-fakes';

const TOKEN = 'gho_fakefakefakefakefakefake0000';
const Login = z.object({ login: z.string() });

describe('github client', () => {
  it('asks only api.github.com over https, with the token in a header', async () => {
    const gh = fakeGithub({ '/user': { body: { login: 'me', extra: 'dropped' } } });
    const client = createGithubClient(TOKEN, gh);
    expect(await client.get('/user', Login)).toEqual({ login: 'me' });
    const req = gh.requests[0]!;
    expect(req.url).toBe('https://api.github.com/user');
    expect(req.url).not.toContain(TOKEN);
    expect((req.init.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`);
    expect(req.init.method).toBe('GET');
    expect(req.init.redirect).toBe('error');
  });

  it('refuses paths that could leave the API', () => {
    expect(() => apiUrl('https://evil.test/x')).toThrow(GithubFailed);
    expect(() => apiUrl('//evil.test/x')).toThrow(GithubFailed);
    expect(() => apiUrl('/repos/../x')).toThrow(GithubFailed);
    expect(() => apiUrl('/repos/a b')).toThrow(GithubFailed);
    expect(() => apiUrl('/user@evil.test')).toThrow(GithubFailed);
    expect(apiUrl('/repos/o/r/pulls?state=open&per_page=50')).toBe(
      'https://api.github.com/repos/o/r/pulls?state=open&per_page=50',
    );
  });

  it('turns answers into clear errors', async () => {
    const gh = fakeGithub({
      '/a': { status: 401 },
      '/b': { status: 500 },
      '/c': { body: { nope: 1 } },
      '/d': { status: 404 },
    });
    const client = createGithubClient(TOKEN, gh);
    await expect(client.get('/a', Login)).rejects.toBeInstanceOf(GithubAuthFailed);
    await expect(client.get('/b', Login)).rejects.toBeInstanceOf(GithubFailed);
    await expect(client.get('/c', Login)).rejects.toBeInstanceOf(GithubFailed);
    await expect(client.get('/d', Login)).rejects.toBeInstanceOf(GithubFailed);
    expect(await client.get('/d', Login, { optional: true })).toBeNull();
  });

  it('reports rate limits with when to try again', async () => {
    const gh = fakeGithub({
      '/a': {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '2000' },
      },
      '/b': { status: 429, headers: { 'retry-after': '60' } },
    });
    const client = createGithubClient(TOKEN, gh, () => 1_000);
    await expect(client.get('/a', Login)).rejects.toMatchObject({ resetAt: 2_000_000 });
    const err = await client.get('/b', Login).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GithubRateLimited);
    expect((err as GithubRateLimited).resetAt).toBe(61_000);
  });

  it('reads the reset time from headers', () => {
    expect(rateLimitReset(new Headers({}), 5)).toBeNull();
    expect(rateLimitReset(new Headers({ 'x-ratelimit-remaining': '3' }), 5)).toBeNull();
    expect(rateLimitReset(new Headers({ 'x-ratelimit-remaining': '0' }), 5)).toBe(5 + 15 * 60_000);
  });

  it('refuses huge or non-JSON answers', async () => {
    const big = () =>
      Promise.resolve(
        new Response('{}', { status: 200, headers: { 'content-length': '99999999' } }),
      );
    await expect(createGithubClient(TOKEN, big).get('/x', Login)).rejects.toBeInstanceOf(
      GithubFailed,
    );
    const notJson = () => Promise.resolve(new Response('<html>', { status: 200 }));
    await expect(createGithubClient(TOKEN, notJson).get('/x', Login)).rejects.toBeInstanceOf(
      GithubFailed,
    );
    const down = () => Promise.reject(new Error('offline'));
    await expect(createGithubClient(TOKEN, down).get('/x', Login)).rejects.toBeInstanceOf(
      GithubFailed,
    );
  });
});

describe('check rollup', () => {
  const runs = (...r: [string, string | null][]) =>
    CheckRunsSchema.parse({
      total_count: r.length,
      check_runs: r.map(([status, conclusion]) => ({ status, conclusion })),
    });

  it('passes only when everything finished well', () => {
    expect(rollupChecks(runs(['completed', 'success'], ['completed', 'skipped']), null)).toBe(
      'success',
    );
    expect(rollupChecks(runs(['completed', 'success'], ['in_progress', null]), null)).toBe(
      'pending',
    );
    expect(rollupChecks(runs(['completed', 'timed_out'], ['queued', null]), null)).toBe('failure');
    expect(rollupChecks(runs(['completed', 'cancelled']), null)).toBe('failure');
  });

  it('counts commit statuses too, and none means none', () => {
    expect(rollupChecks(null, { state: 'error', total_count: 1 })).toBe('failure');
    expect(rollupChecks(null, { state: 'pending', total_count: 2 })).toBe('pending');
    expect(rollupChecks(runs(), { state: 'pending', total_count: 0 })).toBe('none');
    expect(rollupChecks(runs(['completed', 'success']), { state: 'success', total_count: 1 })).toBe(
      'success',
    );
  });
});
