import { describe, expect, it } from 'vitest';
import type { Agent, RoomState } from '../src/shared/state';
import { freshWatch, type Stuck } from '../src/shared/stuck';
import { MAX_BODY, type NotifyContext } from '../web/src/ui/notify';
import { planStuckNotices, stuckKey, stuckNoticeFor } from '../web/src/ui/stuck-notify';
import { stuckLine } from '../web/src/monitor/view';
import { paletteCommands, type PaletteInput } from '../web/src/ui/palette-commands';
import { BOB_MS, STUCK_MARK, STUCK_MARK_SIZE, stuckBob } from '../web/src/scene/stuck-mark';

const WHY: Stuck = {
  reason: 'same-error',
  text: 'npm test failed 4 times in 6 minutes',
  plain: 'The same step failed 4 times in 6 minutes',
};

const agent = (id: string, stuck: Stuck | null = WHY): Agent => ({
  id,
  sessionId: id,
  parentId: null,
  name: `Agent ${id}`,
  project: 'shop',
  cwd: '/tmp/shop',
  status: 'working',
  activity: null,
  question: null,
  deskIndex: 0,
  detail: null,
  createdAt: 0,
  updatedAt: 0,
  waitingSince: null,
  toolCount: 0,
  model: null,
  usage: null,
  todos: [],
  effect: null,
  watch: freshWatch(0),
  stuck,
  thought: null,
});

const room = (...agents: Agent[]): RoomState => ({
  agents: Object.fromEntries(agents.map((a) => [a.id, a])),
  bossQueue: [],
  deskCount: 6,
});

const ctx = (over: Partial<NotifyContext & { alerts: boolean }> = {}) => ({
  enabled: true,
  hidden: true,
  permission: 'granted' as const,
  privacy: false,
  alerts: true,
  ...over,
});

describe('stuck notifications', () => {
  it('notifies once per stuck spell while the tab is hidden', () => {
    const first = planStuckNotices(room(agent('a')), ctx(), new Set());
    expect(first.notices).toEqual([
      {
        tag: 'stuck:a:same-error',
        title: 'Claude Room',
        body: 'Agent a looks stuck: npm test failed 4 times in 6 minutes',
      },
    ]);
    expect(planStuckNotices(room(agent('a')), ctx(), first.seen).notices).toEqual([]);
  });

  it('forgets a spell once it clears, so the next one notifies again', () => {
    const first = planStuckNotices(room(agent('a')), ctx(), new Set());
    const cleared = planStuckNotices(room(agent('a', null)), ctx(), first.seen);
    expect(cleared.seen.size).toBe(0);
    expect(planStuckNotices(room(agent('a')), ctx(), cleared.seen).notices).toHaveLength(1);
  });

  it('stays quiet with the bell off, no permission, stuck alerts off or the tab visible', () => {
    for (const over of [
      { enabled: false },
      { permission: 'denied' as const },
      { alerts: false },
      { hidden: false },
    ])
      expect(planStuckNotices(room(agent('a')), ctx(over), new Set()).notices).toEqual([]);
    // Seen on screen counts as seen; a hidden tab with the bell off does not.
    expect(planStuckNotices(room(agent('a')), ctx({ hidden: false }), new Set()).seen).toEqual(
      new Set(['stuck:a:same-error']),
    );
    expect(planStuckNotices(room(agent('a')), ctx({ enabled: false }), new Set()).seen.size).toBe(
      0,
    );
  });

  it('privacy mode keeps the reason and drops the command; secrets never show', () => {
    expect(stuckNoticeFor(agent('a'), true).body).toBe(
      'Agent a looks stuck: The same step failed 4 times in 6 minutes',
    );
    const secret = agent('a', { ...WHY, text: 'TOKEN=abcdef123456 make failed 3 times' });
    expect(stuckNoticeFor(secret, false).body).not.toMatch(/abcdef123456/);
    const long = agent('a', { ...WHY, text: 'x'.repeat(400) });
    expect(stuckNoticeFor(long, false).body.length).toBeLessThanOrEqual(MAX_BODY);
    expect(stuckKey(agent('a', null))).toBe('stuck:a:');
  });
});

describe('monitor stuck line', () => {
  it('says why, and only the reason in privacy mode', () => {
    expect(stuckLine(agent('a'), false)).toBe('Looks stuck: npm test failed 4 times in 6 minutes');
    expect(stuckLine(agent('a'), true)).toBe(
      'Looks stuck: The same step failed 4 times in 6 minutes',
    );
    expect(stuckLine(agent('a', null), false)).toBeNull();
  });
});

describe('palette', () => {
  const input = (stuck: string | null): PaletteInput => ({
    agents: [{ id: 'a1', name: 'Ada', project: 'shop', stuck }],
    conversations: false,
    items: [],
    lighting: [],
    pageThemes: [],
    moods: [],
    worlds: [],
    privacy: null,
    replay: null,
    stats: false,
    settings: false,
  });

  it('offers "Why is Ada stuck?" first while Ada looks stuck', () => {
    const [first] = paletteCommands(input(WHY.text));
    expect(first).toMatchObject({
      key: 'stuck:a1',
      label: 'Why is Ada stuck?',
      hint: WHY.text,
      action: { kind: 'monitor', id: 'a1' },
    });
    expect(paletteCommands(input(null)).some((c) => c.key === 'stuck:a1')).toBe(false);
  });
});

describe('the red mark', () => {
  it('is a small pixel "!" with an outline', () => {
    expect(STUCK_MARK_SIZE).toEqual({ w: 10, h: 22 });
    expect(STUCK_MARK.every((row) => row.length === 5)).toBe(true);
  });

  it('hops gently, and never with reduced motion', () => {
    const hops = Array.from({ length: 24 }, (_, i) => stuckBob((i * BOB_MS) / 24, false));
    expect(Math.max(...hops)).toBe(2);
    expect(Math.min(...hops)).toBe(0);
    expect(hops.map((_, i) => stuckBob((i * BOB_MS) / 24, true))).toEqual(Array(24).fill(0));
    expect(stuckBob(-100, false)).toBe(0);
  });
});
