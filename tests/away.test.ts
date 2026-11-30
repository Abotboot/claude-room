import { describe, expect, it } from 'vitest';
import { AWAY_MIN_MS, awaySummary, failureText, type AwaySummary } from '../src/shared/away';
import {
  githubChanges,
  parsePrSnapshot,
  prSnapshot,
  type PrSnapshot,
} from '../src/shared/away-github';
import { awayLines, awaySince, type AwayWords } from '../src/shared/away-lines';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { githubOff, MAX_PRS, type GithubPr, type GithubView } from '../src/shared/github';
import { createRoom, reduce } from '../src/shared/reducer';
import type { Agent } from '../src/shared/state';

const ev = (at: number, payload: Record<string, unknown>): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};

const FROM = 1_000_000;
const TO = FROM + 2 * AWAY_MIN_MS;
const shop = { session_id: 'shop-1', cwd: '/home/dev/shop' };
const blog = { session_id: 'blog-1', cwd: '/home/dev/blog' };
const hook = (who: object, name: string, extra: object = {}) => ({
  ...who,
  hook_event_name: name,
  ...extra,
});
const bashFail = (who: object, command: string) =>
  hook(who, 'PostToolUseFailure', { tool_name: 'Bash', tool_input: { command } });

const liveAgents = (events: readonly RoomEvent[]): Agent[] =>
  Object.values(events.reduce(reduce, createRoom()).agents);

const words = (privacy = false): AwayWords => ({
  privacy,
  time: (ms) => `t${(ms - FROM) / 60_000}`,
  usd: (n) => `$${n.toFixed(2)}`,
});

const summary = (events: RoomEvent[], extra: Partial<Parameters<typeof awaySummary>[0]> = {}) =>
  awaySummary({ events, from: FROM, to: TO, agents: liveAgents(events), ...extra });

const min = (m: number) => FROM + m * 60_000;

describe('awaySummary', () => {
  it('is null when nothing happened', () => {
    expect(summary([])).toBeNull();
    const before = [ev(FROM - 5, hook(shop, 'SessionStart'))];
    expect(awaySummary({ events: before, from: FROM, to: TO, agents: [] })).toBeNull();
    expect(summary([], { costUsd: 0.001 })).toBeNull();
    expect(summary([], { costUsd: Number.NaN })).toBeNull();
  });

  it('lists agents that finished once each, newest first, with names from the office', () => {
    const events = [
      ev(min(1), hook(shop, 'SessionStart')),
      ev(min(2), hook(shop, 'Stop')),
      ev(min(3), hook(blog, 'SessionStart')),
      ev(min(5), hook(shop, 'Stop')),
      ev(min(9), hook(blog, 'SessionEnd')),
    ];
    const s = summary(events);
    expect(s?.finished.map((f) => [f.agent.name, f.at, f.agent.here])).toEqual([
      ['blog', min(9), true],
      ['shop', min(5), true],
    ]);
    const gone = awaySummary({ events, from: FROM, to: TO, agents: [] });
    expect(gone?.finished[0]?.agent).toMatchObject({ name: 'blog', here: false, sub: false });
  });

  it('names a helper by its type', () => {
    const helper = { ...shop, agent_id: 'a1', agent_type: 'Explore' };
    const s = awaySummary({
      events: [ev(min(1), hook(helper, 'Stop'))],
      from: FROM,
      to: TO,
      agents: [],
    });
    expect(s?.finished[0]?.agent).toMatchObject({ id: 'shop-1:a1', name: 'Explore', sub: true });
  });

  it('shows who is waiting now and since when; a new question alone is enough', () => {
    const events = [
      ev(min(1), hook(shop, 'SessionStart')),
      ev(
        min(4),
        hook(shop, 'PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'ls' } }),
      ),
    ];
    const s = summary(events);
    expect(s?.waiting.map((w) => [w.agent.name, w.since])).toEqual([['shop', min(4)]]);
    // A question asked before you left is listed, but alone it is no news.
    const old = liveAgents([
      ev(FROM - 10, hook(shop, 'SessionStart')),
      ev(FROM - 5, hook(shop, 'PermissionRequest', { tool_name: 'Bash', tool_input: {} })),
    ]);
    expect(awaySummary({ events: [], from: FROM, to: TO, agents: old })).toBeNull();
  });

  it('counts failures and keeps the top three, redacted, by how often they happened', () => {
    const secret = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789ABCD';
    const events = [
      ev(min(1), bashFail(shop, 'npm test')),
      ev(min(2), bashFail(shop, 'npm test')),
      ev(min(3), bashFail(blog, `curl -H "x-api-key: ${secret}"`)),
      ev(min(4), bashFail(shop, 'make')),
      ev(min(5), bashFail(shop, 'make lint')),
      ev(min(6), bashFail(blog, 'npm test')),
    ];
    const s = summary(events);
    expect(s?.failCount).toBe(6);
    expect(s?.failures).toHaveLength(3);
    expect(s?.failures[0]).toMatchObject({ count: 3, agent: { name: 'blog' } });
    expect(s?.failures[0]?.text).toContain('npm test');
    expect(JSON.stringify(s)).not.toContain(secret);
  });

  it('takes the first non-empty line of a failure message', () => {
    const e = { ...ev(min(1), bashFail(shop, 'x')), message: '\n  first line  \nsecond' };
    expect(failureText(e)).toBe('first line');
    expect(failureText({ ...e, message: null, activity: null })).toBe('A step failed');
    expect(failureText({ ...e, message: '   ' })).toBe('A step failed');
  });

  it('counts tasks moved into Done and who did the most', () => {
    const todo = (todos: object[]) =>
      hook(shop, 'PreToolUse', { tool_name: 'TodoWrite', tool_input: { todos } });
    const list = (a: string, b: string) => [
      { content: 'one', status: a, activeForm: 'one' },
      { content: 'two', status: b, activeForm: 'two' },
    ];
    const events = [
      ev(min(1), todo(list('pending', 'pending'))),
      ev(min(2), todo(list('completed', 'in_progress'))),
      ev(min(3), todo(list('completed', 'completed'))),
    ];
    const s = summary(events);
    expect(s?.tasksDone).toBe(2);
    expect(s?.tasksBy?.name).toBe('shop');
  });

  it('counts from the list as it was when you left, not the live one', () => {
    const todo = (todos: object[]) =>
      hook(shop, 'PreToolUse', { tool_name: 'TodoWrite', tool_input: { todos } });
    const list = (a: string, b: string) => [
      { content: 'one', status: a, activeForm: 'one' },
      { content: 'two', status: b, activeForm: 'two' },
    ];
    const events = [
      ev(FROM - 60_000, todo(list('pending', 'pending'))),
      ev(min(2), todo(list('completed', 'pending'))),
      ev(min(3), todo(list('completed', 'completed'))),
    ];
    // Live agent: its list now is all done, which must not be the starting point.
    expect(summary(events)?.tasksDone).toBe(2);
    // Completions before you left do not count.
    const early = [
      ev(FROM - 120_000, todo(list('pending', 'pending'))),
      ev(FROM - 60_000, todo(list('completed', 'pending'))),
      ev(min(3), todo(list('completed', 'completed'))),
    ];
    expect(summary(early)?.tasksDone).toBe(1);
  });

  it('counts a task finished by an agent that has since gone home', () => {
    const todo = (status: string) =>
      hook(shop, 'PreToolUse', {
        tool_name: 'TodoWrite',
        tool_input: { todos: [{ content: 'ship it', status, activeForm: 'ship' }] },
      });
    const events = [
      ev(FROM - 60_000, todo('in_progress')),
      ev(min(2), todo('completed')),
      ev(min(3), hook(shop, 'SessionEnd')),
    ];
    const s = awaySummary({ events, from: FROM, to: TO, agents: [] });
    expect(s?.tasksDone).toBe(1);
    expect(s?.tasksBy).toMatchObject({ name: 'shop', here: false });
    // Lookback events alone are no news.
    expect(awaySummary({ events: events.slice(0, 1), from: FROM, to: TO, agents: [] })).toBeNull();
  });

  it('says when the history was cut short', () => {
    const s = summary([ev(min(1), hook(shop, 'Stop'))], { partial: true });
    expect(s?.partial).toBe(true);
    expect(awayLines(s as AwaySummary, words()).at(-1)).toMatchObject({
      key: 'partial',
      text: 'Counts may be incomplete: there was too much to read.',
      target: null,
    });
    expect(summary([ev(min(1), hook(shop, 'Stop'))])?.partial).toBe(false);
  });

  it('keeps GitHub changes and the cost, and ignores events outside the window', () => {
    const change = { kind: 'opened', key: 'me/shop#1', title: 'Fix', checks: 'pending' } as const;
    const s = summary([ev(TO + 1, hook(shop, 'Stop'))], { github: [change], costUsd: 1.5 });
    expect(s).toMatchObject({ finished: [], github: [change], costUsd: 1.5 });
  });
});

const pr = (n: number, checks: GithubPr['checks'], title = `PR ${n}`): GithubPr => ({
  repo: 'me/shop',
  number: n,
  title,
  branch: `b${n}`,
  url: `https://github.com/me/shop/pull/${n}`,
  draft: false,
  mine: true,
  checks,
});
const desk = (repo: string, branch: string) => ({ cwd: `/w/${branch}`, repo, branch, pr: null });
const view = (prs: GithubPr[], desks = [desk('me/shop', 'main')]): GithubView => ({
  ...githubOff(),
  state: 'ready',
  prs,
  desks,
});

describe('GitHub while away', () => {
  it('snapshots only a ready card', () => {
    expect(prSnapshot(null)).toBeNull();
    expect(prSnapshot(githubOff())).toBeNull();
    expect(prSnapshot(view([pr(1, 'success')]))).toEqual({
      'me/shop#1': { title: 'PR 1', checks: 'success', branch: 'b1', mine: true },
    });
  });

  it('parses a stored snapshot and drops anything odd', () => {
    const ok: PrSnapshot = { 'me/shop#1': { title: 'x', checks: 'failure' } };
    expect(parsePrSnapshot(ok)).toEqual(ok);
    const full = { 'me/shop#1': { title: 'x', checks: 'none', branch: 'fix/a', mine: false } };
    expect(parsePrSnapshot(full)).toEqual(full);
    expect(parsePrSnapshot({ a: { title: 'x', checks: 'none', branch: 'a b' } })).toBeNull();
    expect(parsePrSnapshot({ a: { title: 'x', checks: 'green' } })).toBeNull();
    expect(parsePrSnapshot('nope')).toBeNull();
  });

  it('finds new, finished-check and closed pull requests', () => {
    const before = prSnapshot(view([pr(1, 'pending'), pr(2, 'success'), pr(3, 'none')]));
    const now = view([pr(1, 'failure'), pr(3, 'pending'), pr(4, 'pending')]);
    expect(githubChanges(before, now).map((c) => [c.kind, c.key, c.checks])).toEqual([
      ['opened', 'me/shop#4', 'pending'],
      ['checks', 'me/shop#1', 'failure'],
      ['closed', 'me/shop#2', 'success'],
    ]);
    expect(githubChanges(null, now)).toEqual([]);
    expect(githubChanges(before, null)).toEqual([]);
    expect(githubChanges(before, githubOff())).toEqual([]);
  });

  it('does not call a pull request closed when its agent left the office', () => {
    const before = prSnapshot(view([pr(12, 'pending')]));
    // The agent in me/shop went home: no desk there now, so the card stopped listing its PRs.
    expect(githubChanges(before, view([], []))).toEqual([]);
    // After a restart with an agent in another repo only.
    expect(githubChanges(before, view([], [desk('me/blog', 'main')]))).toEqual([]);
  });

  it('does not call a pull request closed when its agent switched branch', () => {
    const other: GithubPr = { ...pr(7, 'none'), mine: false };
    const before = prSnapshot(view([other], [desk('me/shop', 'b7')]));
    expect(githubChanges(before, view([], [desk('me/shop', 'main')]))).toEqual([]);
    const gone = githubChanges(before, view([], [desk('me/shop', 'b7')]));
    expect(gone.map((c) => [c.kind, c.key])).toEqual([['closed', 'me/shop#7']]);
  });

  it('skips closed when either list was cut at its cap, or the snapshot is from before', () => {
    const many = Array.from({ length: 40 }, (_, i) => pr(i + 1, 'none'));
    const before = prSnapshot(view(many));
    expect(githubChanges(before, view([])).some((c) => c.kind === 'closed')).toBe(false);
    const full = Array.from({ length: MAX_PRS }, (_, i) => pr(i + 100, 'none'));
    const small = prSnapshot(view([pr(1, 'none')]));
    expect(githubChanges(small, view(full)).some((c) => c.kind === 'closed')).toBe(false);
    // Remembered by an older version: no branch or owner, so it is never called closed.
    const old: PrSnapshot = { 'me/shop#1': { title: 'x', checks: 'none' } };
    expect(githubChanges(old, view([]))).toEqual([]);
  });
});

const busy = (): AwaySummary => {
  const helper = { ...blog, agent_id: 'h', agent_type: 'Plan' };
  const events = [
    ev(min(1), hook(shop, 'SessionStart')),
    ev(min(2), hook(blog, 'SessionStart')),
    ev(min(3), hook({ ...blog, session_id: 'b2' }, 'Stop')),
    ev(min(3), hook({ ...blog, session_id: 'b3' }, 'Stop')),
    ev(min(4), hook(helper, 'Stop')),
    ev(min(5), hook(shop, 'Stop')),
    ev(min(6), bashFail(shop, 'npm test')),
    ev(min(7), bashFail(shop, 'npm test')),
    ev(min(8), hook(blog, 'PermissionRequest', { tool_name: 'Bash', tool_input: {} })),
    ev(
      min(9),
      hook(shop, 'PreToolUse', {
        tool_name: 'TaskUpdate',
        tool_input: { taskId: '1', status: 'completed' },
      }),
    ),
  ];
  const s = summary(events, {
    costUsd: 2.5,
    github: [
      { kind: 'opened', key: 'me/shop#4', title: 'New', checks: 'pending' },
      { kind: 'checks', key: 'me/shop#1', title: 'Old', checks: 'failure' },
      { kind: 'closed', key: 'me/shop#2', title: 'Gone', checks: 'success' },
    ],
  });
  if (!s) throw new Error('expected a summary');
  return { ...s, tasksDone: 2, tasksBy: s.finished[0]?.agent ?? null };
};

describe('awayLines', () => {
  it('says it all, most urgent first, and every named line opens something', () => {
    const s = busy();
    const lines = awayLines(s, words());
    expect(awaySince(s, words())).toBe('Since t0');
    expect(lines.map((l) => l.text)).toEqual([
      'blog is waiting for you since t8',
      '2 steps failed',
      '$ npm test (2 times)',
      'shop finished at t5',
      'Plan finished at t4',
      'blog #2 finished at t3',
      'And 1 more finished',
      '2 tasks done, most by shop',
      'New pull request me/shop#4: New',
      'me/shop#1 checks failed: Old',
      'me/shop#2 was merged or closed: Gone',
      'About $2.50 spent',
    ]);
    expect(new Set(lines.map((l) => l.key)).size).toBe(lines.length);
    const opens = lines.filter((l) => l.target !== null).map((l) => l.target?.kind);
    expect(opens).toEqual([
      'agent',
      'agent',
      'agent',
      'agent',
      'agent',
      'agent',
      'agent',
      'github',
      'github',
      'github',
      'stats',
    ]);
  });

  it('shows counts only in privacy mode: no names, failures or titles', () => {
    const lines = awayLines(busy(), words(true));
    expect(lines.map((l) => l.text)).toEqual([
      '1 agent is waiting for you',
      '2 steps failed',
      '4 agents finished',
      '2 tasks done',
      '3 GitHub changes',
      'About $2.50 spent',
    ]);
    const text = JSON.stringify(lines);
    for (const secret of ['shop', 'blog', 'npm', 'New', 'Plan']) expect(text).not.toContain(secret);
    expect(lines.some((l) => l.target?.kind === 'agent')).toBe(false);
  });

  it('says several agents are waiting, and leaves out empty parts', () => {
    const s = busy();
    const two = { ...s, waiting: [...s.waiting, ...s.waiting] };
    expect(awayLines(two, words(true))[0]?.text).toBe('2 agents are waiting for you');
    const quiet: AwaySummary = {
      ...s,
      finished: [],
      waiting: [],
      failCount: 0,
      failures: [],
      tasksDone: 0,
      tasksBy: null,
      github: [],
      costUsd: 1,
    };
    expect(awayLines(quiet, words()).map((l) => l.text)).toEqual(['About $1.00 spent']);
    const single = { ...quiet, tasksDone: 1, tasksBy: null, costUsd: null };
    expect(awayLines(single, words()).map((l) => l.text)).toEqual(['1 task done']);
  });
});
