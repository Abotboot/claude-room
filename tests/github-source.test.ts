import { describe, expect, it } from 'vitest';
import { tmpdir } from 'node:os';
import {
  collectGithub,
  MAX_CHECK_PAGES,
  notificationUrl,
  summarizeNotifications,
} from '../src/server/github/collect';
import { createGithubClient } from '../src/server/github/client';
import {
  GithubAuthFailed,
  GithubUnavailable,
  NO_GH,
  NOT_LOGGED_IN,
} from '../src/server/github/errors';
import { MAX_REPOS, resolveFolders, usableCwd } from '../src/server/github/repos';
import { createGhSource } from '../src/server/github/source';
import { NotificationSchema } from '../src/server/github/api-schemas';
import { fakeGithub, fakeRunner, pull, SHA_A, SHA_B } from './helpers/github-fakes';

const TOKEN = 'gho_fakefakefakefakefakefake0000';
const gitKey = (cwd: string, ...args: string[]) =>
  ['git', '-C', cwd, '-c', 'core.fsmonitor=false', ...args].join(' ');
const repoOf = (cwd: string, remote: string, branch: string) => ({
  [gitKey(cwd, 'remote', 'get-url', 'origin')]: `${remote}\n`,
  [gitKey(cwd, 'rev-parse', '--abbrev-ref', 'HEAD')]: `${branch}\n`,
});
const anyFolder = () => true;

const PULLS = '/repos/octo/app/pulls?state=open&per_page=50&sort=updated&direction=desc';
const checks = (sha: string) => `/repos/octo/app/commits/${sha}/check-runs?per_page=100`;
const status = (sha: string) => `/repos/octo/app/commits/${sha}/status`;

function api() {
  return fakeGithub({
    '/user': { body: { login: 'me' } },
    [PULLS]: {
      body: [
        pull({
          number: 1,
          login: 'me',
          ref: 'feat/cart',
          sha: SHA_A,
          title: `Cart${String.fromCharCode(0x202e)} page`,
        }),
        pull({ number: 2, login: 'pal', ref: 'feat/agent', sha: SHA_B }),
        pull({ number: 3, login: 'pal', ref: 'fix/x', reviewers: ['me', 'other'] }),
        pull({ number: 4, login: 'pal', ref: 'unrelated' }),
      ],
    },
    [checks(SHA_A)]: {
      body: { total_count: 1, check_runs: [{ status: 'completed', conclusion: 'failure' }] },
    },
    [status(SHA_A)]: { body: { state: 'pending', total_count: 0 } },
    [checks(SHA_B)]: {
      body: { total_count: 1, check_runs: [{ status: 'in_progress', conclusion: null }] },
    },
    '/notifications?per_page=51': {
      body: [
        {
          unread: true,
          subject: {
            title: 'Review requested',
            url: 'https://api.github.com/repos/octo/app/pulls/3',
            type: 'PullRequest',
          },
          repository: { full_name: 'octo/app', html_url: 'https://github.com/octo/app' },
        },
      ],
    },
  });
}

describe('gh source', () => {
  it('reads PRs, checks, reviews and notifications for the agents’ repos', async () => {
    const run = fakeRunner({
      'gh auth token --hostname github.com': `${TOKEN}\n`,
      ...repoOf('/work/app', 'git@github.com:octo/app.git', 'feat/cart'),
      ...repoOf('/work/agent', 'https://github.com/octo/app', 'feat/agent'),
      ...repoOf('/work/lab', 'https://gitlab.com/octo/app', 'main'),
    });
    const gh = api();
    const source = createGhSource({ run, fetch: gh, usable: anyFolder });
    const data = await source.load(['/work/app', '/work/agent', '/work/lab', '/work/app']);

    expect(data.prs.map((p) => [p.number, p.mine, p.checks])).toEqual([
      [1, true, 'failure'],
      [2, false, 'pending'],
    ]);
    expect(data.prs[0]!.title).toBe('Cart page');
    expect(data.reviews.map((r) => [r.number, r.author])).toEqual([[3, 'pal']]);
    expect(data.notifications).toEqual({
      count: 1,
      more: false,
      latest: [
        { title: 'Review requested', repo: 'octo/app', url: 'https://github.com/octo/app/pull/3' },
      ],
    });
    expect(data.desks).toEqual([
      { cwd: '/work/app', repo: 'octo/app', branch: 'feat/cart', pr: 'octo/app#1' },
      { cwd: '/work/agent', repo: 'octo/app', branch: 'feat/agent', pr: 'octo/app#2' },
    ]);
    // Only api.github.com, and gh was asked for the token once, with fixed arguments.
    expect(gh.requests.every((r) => r.url.startsWith('https://api.github.com/'))).toBe(true);
    expect(run.calls.filter((c) => c.startsWith('gh '))).toEqual([
      'gh auth token --hostname github.com',
    ]);
    // GitLab and the duplicate folder were never asked about on GitHub.
    expect(gh.requests.filter((r) => r.url.includes('/pulls?')).length).toBe(1);
    await source.load([]);
    expect(run.calls.filter((c) => c.startsWith('gh ')).length).toBe(1);
  });

  it('says how to fix a missing or logged-out gh', async () => {
    const missing = createGhSource({
      run: fakeRunner({ 'gh auth token --hostname github.com': 'missing' }),
      fetch: api(),
    });
    await expect(missing.load([])).rejects.toThrow(NO_GH);
    const out = createGhSource({ run: fakeRunner({}), fetch: api() });
    await expect(out.load([])).rejects.toThrow(NOT_LOGGED_IN);
    const odd = createGhSource({
      run: fakeRunner({ 'gh auth token --hostname github.com': 'not a token!' }),
      fetch: api(),
    });
    await expect(odd.load([])).rejects.toBeInstanceOf(GithubUnavailable);
  });

  it('asks gh again after GitHub refuses the token', async () => {
    const run = fakeRunner({
      'gh auth token --hostname github.com': TOKEN,
      ...repoOf('/work/app', 'git@github.com:octo/app.git', 'main'),
    });
    const gh = fakeGithub({ '/user': { body: { login: 'me' } }, [PULLS]: { status: 401 } });
    const source = createGhSource({ run, fetch: gh, usable: anyFolder });
    await expect(source.load(['/work/app'])).rejects.toBeInstanceOf(GithubAuthFailed);
    await expect(source.load(['/work/app'])).rejects.toBeInstanceOf(GithubAuthFailed);
    expect(run.calls.filter((c) => c.startsWith('gh ')).length).toBe(2);
  });

  it('treats a token GitHub refuses at sign-in as logged out, and asks gh again', async () => {
    const run = fakeRunner({ 'gh auth token --hostname github.com': TOKEN });
    const source = createGhSource({ run, fetch: fakeGithub({ '/user': { status: 401 } }) });
    await expect(source.load([])).rejects.toBeInstanceOf(GithubAuthFailed);
    await expect(source.load([])).rejects.toBeInstanceOf(GithubAuthFailed);
    expect(run.calls.filter((c) => c.startsWith('gh ')).length).toBe(2);
  });
});

describe('pull requests and desks', () => {
  const folder = (cwd: string, branch: string) => ({ cwd, repo: 'octo/app', branch });
  const run = (status: string, conclusion: string | null) => ({ status, conclusion });
  const ok = run('completed', 'success');
  const page = (n: number, total: number, runs: unknown[]) => ({
    [`${checks(SHA_A)}${n > 1 ? `&page=${n}` : ''}`]: {
      body: { total_count: total, check_runs: runs },
    },
  });
  const collect = (table: Parameters<typeof fakeGithub>[0], branch = 'feat/cart') => {
    const gh = fakeGithub({
      [PULLS]: { body: [pull({ number: 1, login: 'me', ref: branch })] },
      ...table,
    });
    const client = createGithubClient(TOKEN, gh);
    return { gh, data: collectGithub(client, 'me', [folder('/work/app', branch)]) };
  };

  it('reads every page of check runs, so a failure past the first is seen', async () => {
    const { data } = collect({
      ...page(
        1,
        150,
        Array.from({ length: 100 }, () => ok),
      ),
      ...page(2, 150, [...Array.from({ length: 49 }, () => ok), run('completed', 'failure')]),
    });
    expect((await data).prs[0]!.checks).toBe('failure');
  });

  it('never says checks passed when some runs were not read', async () => {
    const many = Array.from({ length: 100 }, () => ok);
    const table = Object.assign(
      {},
      ...Array.from({ length: MAX_CHECK_PAGES }, (_, i) => page(i + 1, 1000, many)),
    );
    const { data, gh } = collect(table);
    expect((await data).prs[0]!.checks).toBe('pending');
    expect(gh.requests.filter((r) => r.url.includes('/check-runs')).length).toBe(MAX_CHECK_PAGES);
    // A page that cannot be read also leaves the rest unknown.
    const short = collect(
      page(
        1,
        60,
        Array.from({ length: 50 }, () => ok),
      ),
    );
    expect((await short.data).prs[0]!.checks).toBe('pending');
  });

  it('links a desk only to a pull request whose branch is in that repository', async () => {
    const gh = fakeGithub({
      [PULLS]: {
        body: [
          pull({ number: 12, login: 'me', ref: 'main', headRepo: 'me/app-fork' }),
          pull({ number: 13, login: 'me', ref: 'feat/cart' }),
        ],
      },
    });
    const data = await collectGithub(createGithubClient(TOKEN, gh), 'me', [
      folder('/work/main', 'main'),
      folder('/work/cart', 'feat/cart'),
    ]);
    expect(data.prs.map((p) => p.number)).toEqual([12, 13]);
    expect(data.desks.map((d) => d.pr)).toEqual([null, 'octo/app#13']);
  });
});

describe('agent folders', () => {
  it('only uses absolute, existing folders', () => {
    expect(usableCwd(tmpdir())).toBe(true);
    expect(usableCwd('relative/path')).toBe(false);
    expect(usableCwd('/no/such/folder/for/claude-room')).toBe(false);
    expect(usableCwd('/tmp/\u0007bad')).toBe(false);
    expect(usableCwd('')).toBe(false);
    expect(usableCwd('-C')).toBe(false);
  });

  it('skips folders without a github.com origin and odd branch names', async () => {
    const run = fakeRunner({
      ...repoOf('/a', 'https://github.com/octo/app', 'HEAD'),
      ...repoOf('/b', 'https://github.com/octo/app', 'feat/ok'),
      [gitKey('/c', 'remote', 'get-url', 'origin')]: 'fail',
    });
    const folders = await resolveFolders(run, ['/a', '/b', '/c'], anyFolder);
    expect(folders).toEqual([
      { cwd: '/a', repo: 'octo/app', branch: null },
      { cwd: '/b', repo: 'octo/app', branch: 'feat/ok' },
    ]);
  });

  it(`asks about at most ${MAX_REPOS} repositories`, async () => {
    const table = Object.assign(
      {},
      ...Array.from({ length: MAX_REPOS + 3 }, (_, i) =>
        repoOf(`/r${i}`, `https://github.com/octo/r${i}`, 'main'),
      ),
    ) as Record<string, string>;
    const cwds = Array.from({ length: MAX_REPOS + 3 }, (_, i) => `/r${i}`);
    const folders = await resolveFolders(fakeRunner(table), cwds, anyFolder);
    expect(new Set(folders.map((f) => f.repo)).size).toBe(MAX_REPOS);
  });
});

describe('notifications', () => {
  const n = (url: string | null, unread = true) =>
    NotificationSchema.parse({
      unread,
      subject: { title: 'T', url, type: 'Issue' },
      repository: { full_name: 'octo/app', html_url: 'https://github.com/octo/app' },
    });

  it('links to the page on github.com, never the API', () => {
    expect(notificationUrl(n('https://api.github.com/repos/octo/app/issues/9'))).toBe(
      'https://github.com/octo/app/issues/9',
    );
    expect(notificationUrl(n('https://api.github.com/repos/octo/app/releases/1'))).toBe(
      'https://github.com/octo/app',
    );
    expect(notificationUrl(n(null))).toBe('https://github.com/octo/app');
  });

  it('counts unread ones, capped, with the latest five titles', () => {
    const many = Array.from({ length: 60 }, () => n(null));
    const s = summarizeNotifications([...many, n(null, false)]);
    expect(s.count).toBe(50);
    expect(s.more).toBe(true);
    expect(s.latest).toHaveLength(5);
  });

  it('says exactly 50 when there are exactly 50, and 50+ only past that', () => {
    const fifty = summarizeNotifications(Array.from({ length: 50 }, () => n(null)));
    expect(fifty).toMatchObject({ count: 50, more: false });
    const more = summarizeNotifications(Array.from({ length: 51 }, () => n(null)));
    expect(more).toMatchObject({ count: 50, more: true });
  });
});
