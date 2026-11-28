import type { RoomState } from '../../../src/shared/state';
import type { Point } from './layout';

export type Segment = readonly [Point, Point];

/** Ids of the subagents working for a main agent (nothing for subagents themselves). */
export function childrenOf(state: RoomState, id: string): string[] {
  const parent = state.agents[id];
  if (!parent || parent.parentId !== null) return [];
  return Object.values(state.agents)
    .filter((a) => a.parentId === parent.sessionId && a.status !== 'leaving')
    .map((a) => a.id);
}

/** Splits a line into short dashes, for a thin dotted "works for" line. */
export function dottedSegments(a: Point, b: Point, dash = 4, gap = 4): Segment[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len === 0) return [];
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const at = (d: number): Point => ({ x: a.x + ux * d, y: a.y + uy * d });
  const out: Segment[] = [];
  for (let d = 0; d < len; d += dash + gap) out.push([at(d), at(Math.min(len, d + dash))]);
  return out;
}
