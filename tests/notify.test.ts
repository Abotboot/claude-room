import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Agent, RoomState } from '../src/shared/state';
import {
  MAX_BODY,
  WAIT_NOTIFY_MS,
  badgeDot,
  bellDecision,
  isPrivacyMode,
  noticeFor,
  planNotices,
  noticeText,
  type NotifyContext,
} from '../web/src/ui/notify';
import { freshWatch } from '../src/shared/stuck';

const T0 = Date.UTC(2026, 10, 28, 9, 0, 0);

const agent = (id: string, over: Partial<Agent> = {}): Agent => ({
  id,
  sessionId: id,
  parentId: null,
  name: `Agent ${id}`,
  project: 'proj',
  cwd: '/tmp/proj',
  status: 'asking',
  activity: null,
  question: 'Can I run the migration?',
  deskIndex: 0,
  detail: null,
  createdAt: T0,
  updatedAt: T0,
  waitingSince: T0,
  toolCount: 0,
  model: null,
  usage: null,
  todos: [],
  effect: null,
  watch: freshWatch(0),
  stuck: null,
  thought: null,
  ...over,
});

const room = (...agents: Agent[]): RoomState => ({
  agents: Object.fromEntries(agents.map((a) => [a.id, a])),
  bossQueue: agents.filter((a) => a.status === 'asking').map((a) => a.id),
  deskCount: 6,
});

const ctx = (over: Partial<NotifyContext> = {}): NotifyContext => ({
  enabled: true,
  hidden: true,
  permission: 'granted',
  privacy: false,
  ...over,
});

describe('planNotices (fake time)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  it('stays quiet before 30 seconds of waiting', () => {
    vi.advanceTimersByTime(WAIT_NOTIFY_MS - 1);
    const plan = planNotices(room(agent('a')), Date.now(), ctx(), new Set());
    expect(plan.notices).toEqual([]);
  });

  it('notifies once the wait reaches 30 seconds while the tab is hidden', () => {
    vi.advanceTimersByTime(WAIT_NOTIFY_MS);
    const plan = planNotices(room(agent('a')), Date.now(), ctx(), new Set());
    expect(plan.notices).toHaveLength(1);
    expect(plan.notices[0]?.body).toBe('Agent a needs you: Can I run the migration?');
  });

  it('notifies only once per wait', () => {
    vi.advanceTimersByTime(WAIT_NOTIFY_MS);
    const state = room(agent('a'));
    const first = planNotices(state, Date.now(), ctx(), new Set());
    vi.advanceTimersByTime(60_000);
    const second = planNotices(state, Date.now(), ctx(), first.seen);
    expect(second.notices).toEqual([]);
  });

  it('notifies again for a new wait by the same agent', () => {
    vi.advanceTimersByTime(WAIT_NOTIFY_MS);
    const first = planNotices(room(agent('a')), Date.now(), ctx(), new Set());
    vi.advanceTimersByTime(5_000);
    const again = agent('a', { waitingSince: Date.now() });
    vi.advanceTimersByTime(WAIT_NOTIFY_MS);
    const second = planNotices(room(again), Date.now(), ctx(), first.seen);
    expect(second.notices).toHaveLength(1);
  });

  it('never notifies while the tab is visible, and a wait seen there is not re-sent later', () => {
    vi.advanceTimersByTime(WAIT_NOTIFY_MS + 1_000);
    const state = room(agent('a'));
    const visible = planNotices(state, Date.now(), ctx({ hidden: false }), new Set());
    expect(visible.notices).toEqual([]);
    const hidden = planNotices(state, Date.now(), ctx(), visible.seen);
    expect(hidden.notices).toEqual([]);
  });

  it('a wait that was young while visible still notifies once hidden', () => {
    vi.advanceTimersByTime(10_000);
    const state = room(agent('a'));
    const visible = planNotices(state, Date.now(), ctx({ hidden: false }), new Set());
    vi.advanceTimersByTime(WAIT_NOTIFY_MS);
    const hidden = planNotices(state, Date.now(), ctx(), visible.seen);
    expect(hidden.notices).toHaveLength(1);
  });

  it('does nothing when the bell is off or permission is missing', () => {
    vi.advanceTimersByTime(WAIT_NOTIFY_MS);
    const state = room(agent('a'));
    expect(planNotices(state, Date.now(), ctx({ enabled: false }), new Set()).notices).toEqual([]);
    expect(
      planNotices(state, Date.now(), ctx({ permission: 'default' }), new Set()).notices,
    ).toEqual([]);
    expect(
      planNotices(state, Date.now(), ctx({ permission: 'denied' }), new Set()).notices,
    ).toEqual([]);
  });

  it('forgets waits that left the queue and does not mutate the input set', () => {
    vi.advanceTimersByTime(WAIT_NOTIFY_MS);
    const seen = new Set(['gone:1']);
    const plan = planNotices(room(agent('a')), Date.now(), ctx(), seen);
    expect([...seen]).toEqual(['gone:1']);
    expect([...plan.seen]).toEqual([`a:${T0}`]);
  });

  it('ignores queued ids without an agent or a wait start', () => {
    vi.advanceTimersByTime(WAIT_NOTIFY_MS);
    const state: RoomState = {
      agents: { b: agent('b', { waitingSince: null }) },
      bossQueue: ['missing', 'b'],
      deskCount: 6,
    };
    expect(planNotices(state, Date.now(), ctx(), new Set()).notices).toEqual([]);
  });

  it('sends one notice per waiting agent', () => {
    vi.advanceTimersByTime(WAIT_NOTIFY_MS);
    const plan = planNotices(room(agent('a'), agent('b')), Date.now(), ctx(), new Set());
    expect(plan.notices.map((n) => n.tag)).toEqual([`a:${T0}`, `b:${T0}`]);
  });
});

describe('noticeFor', () => {
  it('hides the question in privacy mode', () => {
    const n = noticeFor(agent('a'), true);
    expect(n.body).toBe('Agent a needs you at the boss queue');
    expect(n.body).not.toContain('migration');
  });

  it('falls back when there is no question', () => {
    expect(noticeFor(agent('a', { question: null }), false).body).toBe(
      'Agent a needs you at the boss queue',
    );
  });

  it('redacts secrets and caps the length', () => {
    const n = noticeFor(
      agent('a', { question: `Use API_KEY=abc123secret? ${'x'.repeat(300)}` }),
      false,
    );
    expect(n.body).not.toContain('abc123secret');
    expect(n.body.length).toBeLessThanOrEqual(MAX_BODY);
    expect(n.title).toBe('Claude Room');
  });
});

describe('noticeText', () => {
  it.each([
    ['token=ghp_abcdefghijklmnopqrstuvwxyz0123', 'ghp_'],
    ['use sk-ant-api03-abcdefghijklmnop now', 'abcdefghijklmnop'],
    ['PASSWORD: hunter2hunter2', 'hunter2'],
    ['Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig', 'eyJhbGci'],
    ['hash 0123456789abcdef0123456789abcdef01234567', '0123456789abcdef'],
    // Shapes the shared rules miss but a notification must still hide (lock / shared screens).
    ['push with glpat-AbCd1234EfGh5678IjKl ok?', 'AbCd1234'],
    ['use key=hunter2abc', 'hunter2abc'],
    ['token sk-abc123456789 here', 'abc123456789'],
    ['auth: s3cr3tvalue please', 's3cr3tvalue'],
    ['Bearer abcdefgh', 'abcdefgh'],
    ['pk-live12345678 and rk-test12345678', '12345678'],
    ['gho_abcdefgh12 or ghr_abcdefgh12', 'abcdefgh12'],
    ['blob aGVsbG8gd29ybGQgaGVsbG8gd29ybGQgaGVsbG8gd29y', 'aGVsbG8'],
  ])('hides %s', (input, leaked) => {
    expect(noticeText(input)).not.toContain(leaked);
    expect(noticeText(input)).toContain('***');
  });

  it('does not mask twice what the shared rules already hid', () => {
    expect(noticeText('API_KEY=abcdef123456')).toBe('API_KEY=***');
  });

  it('keeps ordinary text and collapses whitespace', () => {
    expect(noticeText('Edit   src/app.ts\nnow?')).toBe('Edit src/app.ts now?');
  });
});

describe('bellDecision', () => {
  it('turning on asks only when permission is still undecided', () => {
    expect(bellDecision(true, 'default')).toBe('ask');
    expect(bellDecision(true, 'granted')).toBe('on');
    expect(bellDecision(true, 'denied')).toBe('blocked');
    expect(bellDecision(true, 'unsupported')).toBe('blocked');
  });

  it('turning off never asks', () => {
    expect(bellDecision(false, 'default')).toBe('off');
    expect(bellDecision(false, 'granted')).toBe('off');
  });
});

describe('isPrivacyMode', () => {
  it('reads the url flag or the stored setting', () => {
    expect(isPrivacyMode('?privacy', null)).toBe(true);
    expect(isPrivacyMode('?privacy=0', null)).toBe(false);
    expect(isPrivacyMode('', 'on')).toBe(true);
    expect(isPrivacyMode('?demo', 'off')).toBe(false);
  });
  it('matches the Privacy toggle, which stores "1" / "0"', () => {
    expect(isPrivacyMode('', '1')).toBe(true);
    expect(isPrivacyMode('', '0')).toBe(false);
  });
});

describe('badgeDot', () => {
  it('sits in the top right corner inside the icon', () => {
    const d = badgeDot(32);
    expect(d.r + d.border).toBeLessThanOrEqual(32 - d.cx);
    expect(d.cy - d.r - d.border).toBeGreaterThanOrEqual(0);
    expect(d.cx).toBeGreaterThan(16);
    expect(d.cy).toBeLessThan(16);
  });
});
