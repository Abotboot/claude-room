/**
 * Subagent hand-off: a junior first walks over to its senior to pick up the brief (then
 * carries it to work), and at the end carries its report back before leaving.
 */
import { tileCenter, toTile, type Point } from './layout';

/** How long the junior stands next to the senior for each hand-off. */
export const HANDOFF_DWELL_MS = 1_000;

/** Nearest offsets first: right, left, above, below, then one cell further. */
const OFFSETS: readonly (readonly [number, number])[] = [
  [2, 0],
  [-2, 0],
  [0, -2],
  [0, 2],
  [2, -1],
  [-2, -1],
  [3, 0],
  [-3, 0],
  [0, -3],
  [1, -2],
  [-1, -2],
];

/** A free spot right next to `p` (e.g. beside a senior's chair), or `p` itself. */
export function besideSpot(grid: readonly (readonly boolean[])[], p: Point): Point {
  const t = toTile(p);
  for (const [dx, dy] of OFFSETS) {
    const tile = { x: t.x + dx, y: t.y + dy };
    if (grid[tile.y]?.[tile.x] === true) return tileCenter(tile);
  }
  return p;
}

/** Minimal view of a character for the hand-off runner. */
export interface ErrandWalker {
  readonly point: Point;
  readonly walking: boolean;
  carrying: boolean;
  pose: string;
  seated: boolean;
  walk(path: Point[]): void;
  fadeAfterNextWalk(): void;
}

interface Errand {
  readonly parentId: string;
  readonly carryThere: boolean;
  /** 'work': carry the brief to the normal spot. 'door': hand over the report and leave. */
  readonly then: 'work' | 'door';
  routed: boolean;
  waited: number;
}

interface HandoffAgent {
  readonly id: string;
  readonly parentId: string | null;
  readonly status: string;
}

/**
 * Runs the hand-offs. While a junior has an errand, it owns that character's movement;
 * the director steers it again once `drive` returns false.
 */
export class Handoffs {
  private readonly errands = new Map<string, Errand>();
  private leaving = new Set<string>();

  constructor(
    private readonly grid: readonly (readonly boolean[])[],
    private readonly route: (from: Point, to: Point) => Point[],
    private readonly door: Point,
  ) {}

  /** `fresh` are characters created by this sync (not on the first sync of the page). */
  sync(
    agents: readonly HandoffAgent[],
    present: ReadonlySet<string>,
    fresh: ReadonlySet<string>,
  ): void {
    const here = new Set(agents.map((a) => a.id));
    for (const a of agents) {
      if (!a.parentId || !present.has(a.parentId)) continue;
      if (fresh.has(a.id) && a.status !== 'leaving')
        this.errands.set(a.id, {
          parentId: a.parentId,
          carryThere: false,
          then: 'work',
          routed: false,
          waited: 0,
        });
      if (a.status === 'leaving' && !this.leaving.has(a.id) && !fresh.has(a.id))
        this.errands.set(a.id, {
          parentId: a.parentId,
          carryThere: true,
          then: 'door',
          routed: false,
          waited: 0,
        });
    }
    this.leaving = new Set(agents.filter((a) => a.status === 'leaving').map((a) => a.id));
    for (const id of this.errands.keys())
      if (!here.has(id) && !this.errands.get(id)?.routed) this.errands.delete(id);
  }

  /** Forget every errand (the room view was rebuilt). */
  clear(): void {
    this.errands.clear();
    this.leaving = new Set();
  }

  busy(id: string): boolean {
    return this.errands.has(id);
  }

  /** Moves one junior along its errand. Returns true while the errand still owns it. */
  drive(
    id: string,
    char: ErrandWalker,
    parentAt: (id: string) => Point | undefined,
    dtMs: number,
  ): boolean {
    const e = this.errands.get(id);
    if (!e) return false;
    const parent = parentAt(e.parentId);
    if (!e.routed) {
      if (!parent) return this.drop(id);
      const spot = besideSpot(this.grid, parent);
      char.walk(this.route(char.point, spot));
      char.carrying = e.carryThere;
      char.pose = 'handoff';
      char.seated = false;
      e.routed = true;
      return true;
    }
    if (char.walking) return true;
    e.waited += dtMs;
    if (e.waited < HANDOFF_DWELL_MS) return true;
    this.errands.delete(id);
    if (e.then === 'door') {
      char.pose = 'leave';
      char.walk(this.route(char.point, this.door));
      char.fadeAfterNextWalk();
      return true;
    }
    char.carrying = true; // the brief goes to the desk
    return false;
  }

  private drop(id: string): boolean {
    this.errands.delete(id);
    return false;
  }
}
