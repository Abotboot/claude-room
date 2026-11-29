import { describe, expect, it } from 'vitest';
import {
  cleanText,
  combineChecks,
  githubOff,
  isRepoSlug,
  parseGithubView,
  prForCwd,
  rackLights,
  safeGithubUrl,
  type GithubPr,
  type GithubView,
} from '../src/shared/github';
import { parseGithubRemote } from '../src/shared/github-remote';

const pr = (over: Partial<GithubPr> = {}): GithubPr => ({
  repo: 'octo/app',
  number: 7,
  title: 'Add cart',
  branch: 'feat/cart',
  url: 'https://github.com/octo/app/pull/7',
  draft: false,
  mine: true,
  checks: 'success',
  ...over,
});

const ready = (over: Partial<GithubView> = {}): GithubView => ({
  ...githubOff(),
  state: 'ready',
  updatedAt: 1,
  ...over,
});

describe('github remotes', () => {
  it.each([
    ['https://github.com/octo/app.git', 'octo/app'],
    ['https://github.com/octo/app', 'octo/app'],
    ['https://github.com/octo/app/', 'octo/app'],
    ['git@github.com:octo/app.git', 'octo/app'],
    ['git@github.com:octo/app', 'octo/app'],
    ['ssh://git@github.com/octo/my.app.git', 'octo/my.app'],
    ['https://GitHub.com/Octo-Org/App_1.git\n', 'Octo-Org/App_1'],
  ])('reads %s', (remote, expected) => {
    const ref = parseGithubRemote(remote);
    expect(ref && `${ref.owner}/${ref.repo}`).toBe(expected);
  });

  it.each([
    'https://gitlab.com/octo/app.git',
    'https://github.example.com/octo/app.git',
    'https://github.com.evil.test/octo/app',
    'git@gitlab.example.com:octo/app.git',
    'file:///srv/octo/app',
    '/srv/repos/app',
    'https://github.com/octo',
    'https://github.com/octo/app/extra',
    'https://github.com/-octo/app',
    'https://github.com/octo/..',
    'https://github.com/octo/app?x=1',
    'git@github.com:octo/a b',
    'http://github.com:22/octo/app with space',
    '',
    'x'.repeat(3000),
  ])('ignores %s', (remote) => {
    expect(parseGithubRemote(remote)).toBeNull();
  });
});

describe('github shared rules', () => {
  it('checks owner/repo strictly', () => {
    expect(isRepoSlug('octo/app')).toBe(true);
    expect(isRepoSlug('octo/app/x')).toBe(false);
    expect(isRepoSlug('../app')).toBe(false);
    expect(isRepoSlug('octo/')).toBe(false);
    expect(isRepoSlug('oc to/app')).toBe(false);
  });

  it('only allows https links into github.com', () => {
    expect(safeGithubUrl('https://github.com/octo/app/pull/7')).toBe(
      'https://github.com/octo/app/pull/7',
    );
    expect(safeGithubUrl('http://github.com/octo')).toBeNull();
    expect(safeGithubUrl('https://github.com.evil.test/x')).toBeNull();
    expect(safeGithubUrl('https://gist.github.com/x')).toBeNull();
    expect(safeGithubUrl(`https://user:pw${'@'}github.com/x`)).toBeNull();
    expect(safeGithubUrl('https://github.com:8443/x')).toBeNull();
    expect(safeGithubUrl('javascript:alert(1)')).toBeNull();
    expect(safeGithubUrl('not a url')).toBeNull();
  });

  it('cleans untrusted titles: no control or bidi characters, capped', () => {
    expect(cleanText(`Fix\u0007 the${String.fromCharCode(0x202e)} build\n now`)).toBe(
      'Fix the build now',
    );
    expect(cleanText('x'.repeat(300))).toHaveLength(200);
    expect(cleanText('x'.repeat(300)).endsWith('…')).toBe(true);
  });

  it('rolls CI up: failure, then pending, then success', () => {
    expect(combineChecks(['success', 'failure', 'pending'])).toBe('failure');
    expect(combineChecks(['success', 'pending'])).toBe('pending');
    expect(combineChecks(['success', 'none'])).toBe('success');
    expect(combineChecks([])).toBe('none');
  });

  it('lights the rack only when data is ready', () => {
    expect(rackLights(null)).toBe('off');
    expect(rackLights(githubOff())).toBe('off');
    expect(rackLights(ready({ prs: [pr(), pr({ number: 8, checks: 'pending' })] }))).toBe(
      'pending',
    );
    expect(rackLights(ready())).toBe('none');
  });

  it("finds an agent's pull request by its folder", () => {
    const view = ready({
      prs: [pr()],
      desks: [
        { cwd: '/work/app', repo: 'octo/app', branch: 'feat/cart', pr: 'octo/app#7' },
        { cwd: '/work/other', repo: 'octo/app', branch: 'main', pr: null },
      ],
    });
    expect(prForCwd(view, '/work/app')?.number).toBe(7);
    expect(prForCwd(view, '/work/other')).toBeNull();
    expect(prForCwd(view, '/nowhere')).toBeNull();
    expect(prForCwd(githubOff(), '/work/app')).toBeNull();
  });

  it('validates the feed: anything malformed is dropped', () => {
    expect(parseGithubView(ready({ prs: [pr()] }))).not.toBeNull();
    expect(parseGithubView(ready({ prs: [pr({ url: 'https://evil.test/x' })] }))).toBeNull();
    expect(parseGithubView(ready({ prs: [pr({ repo: '../x' })] }))).toBeNull();
    expect(parseGithubView({ state: 'weird' })).toBeNull();
    expect(parseGithubView(null)).toBeNull();
  });
});
