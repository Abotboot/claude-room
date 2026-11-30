import { describe, expect, it } from 'vitest';
import { createBugNotes } from '../src/server/games/bug-notes';
import { openJsonlStore } from '../src/server/store/jsonl';
import { bugNote, firstLine, parseBugs, type BugView } from '../src/shared/bug-hunt';
import { emptyCoinAcc, foldCoins, openBugs, squash } from '../src/shared/coin-ledger';
import { COIN_RULES, GOLDEN_BUG_TIMES, bugCoins } from '../src/shared/coin-rules';
import { emptyConfig, parseConfig, withBugHunt, withGames } from '../src/shared/config';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { createRoom } from '../src/shared/reducer';
import { phoneConfig } from '../src/server/phone-feed';
import {
  bugLabel,
  crawl,
  floorPoints,
  MAX_ON_SCREEN,
  pickTarget,
  planBugs,
  spawnPoint,
  squashCard,
  worth,
} from '../web/src/games/bug-rules';
import { LAYOUT } from '../web/src/scene/layout';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const AT = new Date(2026, 10, 25, 10).getTime();
const ev = (at: number, payload: Record<string, unknown>): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};
const bash = (hook: string, command: string, agent?: string) => ({
  session_id: 'shop-1',
  cwd: '/home/dev/shop',
  hook_event_name: hook,
  tool_name: 'Bash',
  tool_input: { command },
  ...(agent ? { agent_id: agent } : {}),
});
const fold = (events: RoomEvent[]) => foldCoins(emptyCoinAcc(), events, false).ledger;

const bug = (id: number, extra: Partial<BugView> = {}): BugView => ({
  id: id.toString(16).padStart(16, '0'),
  at: AT + id,
  fixed: false,
  agent: 'shop-1',
  project: 'shop',
  text: 'Running: npm test',
  ...extra,
});

describe('bug hunt: which failures are fixed', () => {
  it('turns a failure golden only when the same command works later', () => {
    const l = fold([
      ev(AT, bash('PostToolUseFailure', 'npm test')),
      ev(AT + 1, bash('PostToolUseFailure', 'npm run lint')),
      ev(AT + 2, bash('PostToolUse', 'ls')),
      ev(AT + 3, bash('PostToolUse', 'npm test', 'helper')),
    ]);
    expect(l.failures.map((f) => f.fixed)).toEqual([false, false]);
    const fixed = foldCoins(
      { ledger: l, lists: new Map() },
      [ev(AT + 4, bash('PostToolUse', 'npm test'))],
      false,
    ).ledger;
    expect(fixed.failures.map((f) => f.fixed)).toEqual([true, false]);
    expect(fixed.today.fix).toBe(COIN_RULES.fix.coins);
  });

  it('keeps two different steps that fail in the same millisecond apart', () => {
    const l = fold([
      ev(AT, bash('PostToolUseFailure', 'npm test')),
      ev(AT, bash('PostToolUseFailure', 'npm run lint')),
      ev(AT, bash('PostToolUseFailure', 'npm run lint')),
    ]);
    expect(l.failures).toHaveLength(2);
  });

  it('never keeps the command text in the ledger', () => {
    const l = fold([ev(AT, bash('PostToolUseFailure', 'deploy --prod secret-place'))]);
    expect(JSON.stringify(l)).not.toContain('secret-place');
  });

  it('pays more for a golden bug, under the day limit', () => {
    const l = fold([
      ev(AT, bash('PostToolUseFailure', 'npm test')),
      ev(AT + 1, bash('PostToolUseFailure', 'npm run build')),
      ev(AT + 2, bash('PostToolUse', 'npm test')),
    ]);
    const [plain, gold] = [l.failures[1], l.failures[0]];
    const a = squash(l, gold?.id ?? '', AT + 3);
    const b = squash(l, plain?.id ?? '', AT + 3);
    expect(a.ok && a.coins).toBe(bugCoins(true));
    expect(b.ok && b.coins).toBe(bugCoins(false));
    expect(bugCoins(true)).toBe(COIN_RULES.bug.coins * GOLDEN_BUG_TIMES);
    const full = {
      ...l,
      today: { ...l.today, bug: COIN_RULES.bug.dailyCap - 1 },
      day: a.ok ? a.ledger.day : 0,
    };
    const capped = squash(full, gold?.id ?? '', AT + 3);
    expect(capped.ok && capped.coins).toBe(1);
  });
});

describe('bug hunt: what failed', () => {
  it('keeps the redacted first line, the agent and the project of a failure only', () => {
    const fail = ev(
      AT,
      bash('PostToolUseFailure', 'curl -H "Authorization: Bearer abc123def456"', 'h1'),
    );
    const note = bugNote(fail);
    expect(note?.agent).toBe('shop-1:h1');
    expect(note?.project).toBe('shop');
    expect(note?.text).not.toContain('abc123def456');
    expect(bugNote(ev(AT, bash('PostToolUse', 'ls')))).toBeNull();
    expect(firstLine('\n  first\nsecond')).toBe('first');
    expect(firstLine('x'.repeat(500)).length).toBeLessThanOrEqual(120);
  });

  it('checks the list the office sends', () => {
    expect(parseBugs({ bugs: [bug(1)] })).toEqual([bug(1)]);
    expect(parseBugs({ bugs: [{ ...bug(1), id: 'nope' }] })).toBeNull();
    expect(parseBugs(null)).toBeNull();
  });

  it('remembers notes live and from the stored events after a restart', () => {
    const fail = ev(AT, bash('PostToolUseFailure', 'npm test'));
    const l = fold([fail]);
    const live = createBugNotes();
    live.add(fail);
    expect(live.view(openBugs(l))[0]?.text).toBe(fail.activity?.label);
    const store = openJsonlStore(join(mkdtempSync(join(tmpdir(), 'cr-bugs-')), 'events.jsonl'));
    store.append(fail);
    const later = createBugNotes();
    later.backfill(openBugs(l), store, AT + 60_000, AT - 86_400_000);
    store.close();
    expect(later.view(openBugs(l))[0]).toMatchObject({ project: 'shop', agent: 'shop-1' });
    const blank = createBugNotes();
    blank.backfill(openBugs(l), null, AT, 0);
    expect(blank.view(openBugs(l))[0]?.text).toBeNull();
  });

  it('forgets the oldest notes past its limit', () => {
    const notes = createBugNotes(2);
    const fails = [1, 2, 3].map((i) => ev(AT + i, bash('PostToolUseFailure', `step ${i}`)));
    for (const f of fails) notes.add(f);
    const l = fold(fails);
    const labels = fails.map((f) => f.activity?.label ?? '');
    expect(notes.view(openBugs(l)).map((b) => b.text)).toEqual([labels[2], labels[1], null]);
  });
});

describe('bug hunt: the floor', () => {
  it('shows the newest bugs, at most eight, and queues the older ones', () => {
    const open = Array.from({ length: 11 }, (_, i) => bug(11 - i));
    const plan = planBugs([], open);
    expect(plan.spawn).toHaveLength(MAX_ON_SCREEN);
    expect(plan.spawn[0]?.id).toBe(bug(11).id);
    expect(plan.queued).toBe(3);
  });

  it('keeps bugs that are out, fills free places, turns fixed ones golden and drops gone ones', () => {
    const shown = [
      { id: bug(1).id, fixed: false },
      { id: bug(2).id, fixed: false },
      { id: bug(3).id, fixed: false },
    ];
    const open = [bug(5), bug(4), bug(2, { fixed: true }), bug(1)];
    const plan = planBugs(shown, open, new Set([bug(4).id]), 3);
    expect(plan.gone).toEqual([bug(3).id]);
    expect(plan.golden).toEqual([bug(2).id]);
    expect(plan.spawn.map((b) => b.id)).toEqual([bug(5).id]);
    expect(plan.queued).toBe(0);
  });

  it('lets a bug crawl out of its agent desk, or the door when there is none', () => {
    const room = createRoom();
    const atDesk = { ...room, agents: { a: { deskIndex: 2 } } } as unknown as typeof room;
    const desk = LAYOUT.desks[2]?.front;
    expect(spawnPoint(LAYOUT, atDesk, 'a')).toEqual({
      x: (desk?.x ?? 0) + (desk?.w ?? 0) / 2,
      y: (desk?.y ?? 0) + (desk?.h ?? 0) + 6,
    });
    expect(spawnPoint(LAYOUT, atDesk, 'gone')).toEqual(LAYOUT.door);
    expect(spawnPoint(LAYOUT, null, null)).toEqual(LAYOUT.door);
  });

  it('wanders only on walkable floor, one step at a time', () => {
    const points = floorPoints(
      [
        [true, false],
        [false, true],
      ],
      10,
    );
    expect(points).toEqual([
      { x: 5, y: 5 },
      { x: 15, y: 15 },
    ]);
    expect(pickTarget(points, 0.99, LAYOUT.door)).toEqual({ x: 15, y: 15 });
    expect(pickTarget([], 0.5, LAYOUT.door)).toEqual(LAYOUT.door);
    const half = crawl({ x: 0, y: 0 }, { x: 100, y: 0 }, 50, 1000);
    expect(half).toEqual({ at: { x: 50, y: 0 }, arrived: false });
    expect(crawl({ x: 0, y: 0 }, { x: 10, y: 0 }, 50, 1000).arrived).toBe(true);
    expect(crawl({ x: 3, y: 3 }, { x: 3, y: 3 }, 50, 0).arrived).toBe(true);
  });
});

describe('bug hunt: the card', () => {
  const base = {
    bug: bug(1),
    coins: 1,
    error: null,
    privacy: false,
    hideNames: false,
    name: 'shop',
    canMonitor: true,
  };

  it('says what failed, who and where, with a link to their monitor', () => {
    const c = squashCard(base);
    expect(c.title).toBe('Bug');
    expect(c.lead).toBe('Squashed! +1 coin.');
    expect(c.sections[0]?.rows).toEqual([{ text: 'Running: npm test' }, { text: 'shop' }]);
    const helper = squashCard({ ...base, name: 'reviewer' });
    expect(helper.sections[0]?.rows[1]).toEqual({ text: 'reviewer', note: 'shop' });
    expect(c.buttons).toEqual([{ action: 'monitor', label: "Open shop's monitor" }]);
  });

  it('hides the failure text in privacy mode and the project with hidden names', () => {
    const c = squashCard({
      ...base,
      privacy: true,
      hideNames: true,
      name: null,
      canMonitor: false,
    });
    expect(JSON.stringify(c)).not.toContain('npm test');
    expect(c.sections[0]?.rows[1]).toEqual({ text: 'An agent' });
    expect(c.buttons).toEqual([]);
  });

  it('explains golden bugs, the day limit and failures', () => {
    const gold = squashCard({
      ...base,
      bug: bug(1, { fixed: true, text: null }),
      coins: 3,
      name: null,
    });
    expect(gold.title).toBe('Golden bug');
    expect(gold.lead).toBe('Squashed! +3 coins.');
    expect(JSON.stringify(gold)).toContain('no longer knows');
    expect(JSON.stringify(gold)).toContain('An agent who left');
    expect(squashCard({ ...base, coins: 0 }).lead).toContain('daily limit');
    expect(squashCard({ ...base, coins: null, error: 'squashed' }).lead).toContain('already');
    expect(squashCard({ ...base, coins: null, error: 'weird' }).lead).toContain('comes back');
    expect(bugLabel('shop', true)).toContain('Golden bug');
    expect(bugLabel(null, false)).toBe('Bug, from a failed step. Press Enter to squash it.');
    expect(worth(true)).toBeGreaterThan(worth(false));
  });
});

describe('bug hunt: the switch', () => {
  it('is on by default, saved as an off flag, and never sent to phones', () => {
    const on = withGames(emptyConfig(), true);
    expect(on.bugHunt).toBeUndefined();
    const off = withBugHunt(on, false);
    expect(off.bugHunt).toBe(false);
    expect(parseConfig(off)).toEqual(off);
    expect(withBugHunt(off, true)).toEqual(on);
    expect(phoneConfig(off).bugHunt).toBeUndefined();
  });
});
