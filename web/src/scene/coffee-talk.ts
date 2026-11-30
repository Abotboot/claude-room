/**
 * Coffee talk, part 3: who may talk to whom right now. Two agents on a break (coffee machine
 * or sofa) standing close together swap a line each, at most once per pair every 5 minutes. Pure.
 */
import type { Point } from './layout';

/** Each pair talks at most this often. */
export const PAIR_COOLDOWN_MS = 5 * 60 * 1000;
/** Both must have stood still this long, so nobody talks while still sitting down. */
export const SETTLE_MS = 2_000;
/** How close two agents stand to chat (the coffee spots and the sofa seats, not across the room). */
export const NEAR_PX = 200;
/** The poses of an agent on a break: at the coffee machine or resting on the sofa. */
export const BREAK_POSES: ReadonlySet<string> = new Set(['coffee', 'rest']);

export interface Talker {
  readonly id: string;
  readonly point: Point;
  readonly pose: string;
  readonly walking: boolean;
  readonly dwellMs: number;
  /** Helpers (subagents) stay out of it: they never take breaks of their own. */
  readonly helper: boolean;
}

/** The same key whichever agent is named first. */
export const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

const onBreak = (t: Talker): boolean =>
  !t.walking && !t.helper && BREAK_POSES.has(t.pose) && t.dwellMs >= SETTLE_MS;

const near = (a: Point, b: Point): boolean => Math.hypot(a.x - b.x, a.y - b.y) <= NEAR_PX;

/**
 * The next pair to talk, or null. Pairs that talked within the cooldown are skipped; the pair
 * that talked longest ago (or never) goes first, so everyone gets a turn.
 */
export function nextPair(
  talkers: readonly Talker[],
  lastTalk: ReadonlyMap<string, number>,
  now: number,
): readonly [string, string] | null {
  const free = talkers.filter(onBreak).sort((a, b) => a.id.localeCompare(b.id));
  const pairs = free.flatMap((a, i) =>
    free
      .slice(i + 1)
      .filter((b) => near(a.point, b.point))
      .map((b) => ({ pair: [a.id, b.id] as const, last: lastTalk.get(pairKey(a.id, b.id)) })),
  );
  const ready = pairs.filter((p) => p.last === undefined || now - p.last >= PAIR_COOLDOWN_MS);
  const oldest = ready.sort((x, y) => (x.last ?? 0) - (y.last ?? 0))[0];
  return oldest?.pair ?? null;
}

/** Forget pairs whose cooldown is over, so the map never grows without end. */
export function prune(lastTalk: ReadonlyMap<string, number>, now: number): Map<string, number> {
  return new Map([...lastTalk].filter(([, at]) => now - at < PAIR_COOLDOWN_MS));
}

/** A small number from a text, to vary the lines between pairs and over time. */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0) % 100_000;
}
