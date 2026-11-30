/**
 * Bug Hunt rules: which bugs are on the floor, which wait, where a bug crawls out and how it
 * moves, and what its card says. Every bug is one real failed step. Pure.
 */
import type { BugView } from '../../../src/shared/bug-hunt';
import { bugCoins } from '../../../src/shared/coin-rules';
import type { RoomState } from '../../../src/shared/state';
import type { Layout, Point } from '../scene/layout';
import { card, plural, type ItemCardModel } from '../ui/item-card';
import { deskOf } from '../ui/selection';

/** Most bugs on the floor at once; the rest wait their turn. */
export const MAX_ON_SCREEN = 8;
/** Floor speed in world pixels a second. Golden bugs are easy: slow and big. */
export const BUG_SPEED = 30;
export const GOLDEN_SPEED = 12;
/** How long a bug stays put in one place with reduced motion, before it fades to the next. */
export const STILL_MS = 6_000;

export interface ShownBug {
  readonly id: string;
  readonly fixed: boolean;
}

export interface BugPlan {
  /** New bugs to put on the floor now, newest first. */
  readonly spawn: readonly BugView[];
  /** Bugs on the floor that turned golden (their step worked later). */
  readonly golden: readonly string[];
  /** Bugs on the floor that are no longer open (squashed in another tab, or too old). */
  readonly gone: readonly string[];
  /** Open bugs waiting for a free place on the floor. */
  readonly queued: number;
}

/**
 * Plans the floor from the office's open bugs (newest first). Bugs already out stay; free
 * places go to the newest waiting bugs, so older ones wait in the queue. `busy` bugs (being
 * squashed right now) are left alone.
 */
export function planBugs(
  shown: readonly ShownBug[],
  open: readonly BugView[],
  busy: ReadonlySet<string> = new Set(),
  max = MAX_ON_SCREEN,
): BugPlan {
  const byId = new Map(open.map((b) => [b.id, b]));
  const gone = shown.filter((s) => !byId.has(s.id) && !busy.has(s.id)).map((s) => s.id);
  const golden = shown.filter((s) => !s.fixed && byId.get(s.id)?.fixed).map((s) => s.id);
  const out = new Set([...shown.map((s) => s.id), ...busy]);
  const waiting = open.filter((b) => !out.has(b.id));
  const free = Math.max(0, max - (shown.length - gone.length));
  const spawn = waiting.slice(0, free);
  return { spawn, golden, gone, queued: waiting.length - spawn.length };
}

/** Where a bug crawls out: under its agent's desk, or the door when the agent has none. */
export function spawnPoint(layout: Layout, room: RoomState | null, agent: string | null): Point {
  const desk = agent === null ? null : deskOf(room, agent, layout.desks.length);
  const front = desk === null ? null : layout.desks[desk]?.front;
  if (!front) return layout.door;
  return { x: front.x + front.w / 2, y: front.y + front.h + 6 };
}

/** The middle of every walkable cell: places a bug may wander to. */
export function floorPoints(grid: readonly (readonly boolean[])[], cell: number): Point[] {
  return grid.flatMap((row, y) =>
    row.flatMap((ok, x) => (ok ? [{ x: (x + 0.5) * cell, y: (y + 0.5) * cell }] : [])),
  );
}

/** A random place on the floor (rand in [0, 1)), or `fallback` when there is none. */
export function pickTarget(points: readonly Point[], rand: number, fallback: Point): Point {
  return points[Math.floor(rand * points.length)] ?? fallback;
}

/** One step towards the target; `arrived` once it is reached. */
export function crawl(
  from: Point,
  to: Point,
  speed: number,
  dtMs: number,
): { readonly at: Point; readonly arrived: boolean } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  const reach = (speed * Math.max(0, dtMs)) / 1000;
  if (dist <= reach || dist === 0) return { at: to, arrived: true };
  return {
    at: { x: from.x + (dx / dist) * reach, y: from.y + (dy / dist) * reach },
    arrived: false,
  };
}

/** What the bug's button says to a screen reader. */
export function bugLabel(name: string | null, golden: boolean): string {
  const what = golden ? 'Golden bug, the step was fixed later' : 'Bug';
  return `${what}, from a failed step${name ? ` by ${name}` : ''}. Press Enter to squash it.`;
}

export interface SquashInfo {
  readonly bug: BugView;
  /** Coins this squash paid, or null when the office did not count it. */
  readonly coins: number | null;
  /** 'squashed' (already, in another tab), 'busy' or 'offline'; null when it worked. */
  readonly error: string | null;
  readonly privacy: boolean;
  readonly hideNames: boolean;
  /** The agent's name as shown now, or null when it left. */
  readonly name: string | null;
  readonly canMonitor: boolean;
}

const LEADS: Readonly<Record<string, string>> = {
  squashed: 'That bug was already squashed, maybe in another tab.',
  busy: 'Too many squashes at once. Wait a moment.',
  offline: 'Could not reach the office, so no coins this time. The bug comes back.',
};

function lead(s: SquashInfo): string {
  if (s.error) return LEADS[s.error] ?? LEADS.offline ?? '';
  const coins = s.coins ?? 0;
  if (coins === 0) return 'Squashed. Bugs pay nothing more today, the daily limit is reached.';
  return `Squashed! +${plural(coins, 'coin')}.`;
}

/** The small card after a squash: what really failed, who and where, and their monitor. */
export function squashCard(s: SquashInfo): ItemCardModel {
  const text = s.privacy
    ? 'Hidden in privacy mode.'
    : (s.bug.text ?? 'The office no longer knows what failed.');
  const who = s.name ?? (s.hideNames ? 'An agent' : 'An agent who left');
  const where = s.hideNames || !s.bug.project || s.bug.project === who ? undefined : s.bug.project;
  return card(s.bug.fixed ? 'Golden bug' : 'Bug', {
    lead: lead(s),
    sections: [
      {
        heading: s.bug.fixed ? 'What failed (fixed later)' : 'What failed',
        rows: [{ text }, { text: who, ...(where ? { note: where } : {}) }],
      },
    ],
    buttons:
      s.canMonitor && s.name ? [{ action: 'monitor', label: `Open ${s.name}'s monitor` }] : [],
  });
}

/** Coins a squash would pay before the day's cap (for the card's hint). */
export const worth = (golden: boolean): number => bugCoins(golden);
