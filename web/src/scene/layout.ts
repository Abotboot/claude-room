import { RACK_FOOTPRINT } from './github-spots';
import { EASEL_FOOTPRINT } from './workflow-spot';

/**
 * Floor plan for the designed office background (1080×810, 2× pixel art).
 * Everything is in world pixels; the walk grid is derived from it.
 */
export interface Point {
  readonly x: number;
  readonly y: number;
}
export interface Rect extends Point {
  readonly w: number;
  readonly h: number;
}
/** A walk-grid cell. */
export type Tile = Point;

export type SpotKind =
  'bookshelf' | 'terminal' | 'window' | 'whiteboard' | 'coffee' | 'sofa' | 'lounge';

export interface Desk {
  /** Where the agent stands to sit down (walkable, just behind the desk). */
  readonly chair: Point;
  /** Desk area drawn over seated agents so the desk hides their legs. */
  readonly front: Rect;
  /** Monitor screen, animated when the owner types. */
  readonly screen: Rect;
}

export interface Layout {
  readonly width: number;
  readonly height: number;
  readonly cell: number;
  /** How far below the chair point a seated agent's feet are drawn. */
  readonly sitDrop: number;
  readonly blocked: readonly Rect[];
  readonly walkableExtra: readonly Rect[];
  readonly desks: readonly Desk[];
  readonly door: Point;
  readonly bossLabel: Point;
  readonly queue: readonly Point[];
  readonly spots: Readonly<Record<SpotKind, readonly Point[]>>;
  /**
   * Open floor for a busy office: once every desk, spot and lounge place is taken, more agents
   * stand here (spread out, in this order) instead of piling up on the door.
   */
  readonly crowd: readonly Point[];
}

const r = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });
const p = (x: number, y: number): Point => ({ x, y });

const COLS = [0, 1, 2];
const ROWS = [0, 1];
const CHAIR_X = [
  [350, 570, 802],
  [350, 582, 802],
];

/**
 * Furniture footprints on the floor plan (nobody walks through them). Named so a drawn world
 * can put its furniture exactly where the painted office has it.
 */
export const FIXTURES = {
  wall: r(0, 0, 1080, 150),
  bookshelf: r(104, 0, 124, 165),
  /** Boss desk and chair. */
  bossDesk: r(418, 118, 244, 166),
  globe: r(754, 134, 52, 60),
  coffeeNook: r(894, 94, 88, 74),
  serverRack: r(988, 0, 80, 178),
  terminalDesk: r(984, 192, 84, 90),
  /** Left upper, right, left lower. */
  plants: [r(20, 338, 52, 80), r(994, 472, 54, 80), r(16, 648, 56, 80)],
  lamps: [r(30, 512, 48, 100), r(930, 396, 44, 98)],
  sofa: r(844, 684, 218, 70),
  sideTable: r(802, 708, 46, 64),
} as const;

const desks: Desk[] = ROWS.flatMap((row) =>
  COLS.map((col) => ({
    chair: p(CHAIR_X[row]?.[col] ?? 350, 418 + row * 192),
    front: r(232 + col * 220, 452 + row * 192, 176, 56),
    screen: r(252 + col * 220, 404 + row * 192, 60, 34),
  })),
);

export const LAYOUT: Layout = {
  width: 1080,
  height: 810,
  cell: 15,
  sitDrop: 60,
  desks,
  door: p(56, 160),
  bossLabel: p(540, 248),
  queue: [
    p(536, 332),
    p(476, 332),
    p(416, 332),
    p(356, 332),
    p(596, 332),
    p(656, 332),
    p(536, 372),
    p(476, 372),
  ],
  spots: {
    bookshelf: [p(150, 210), p(190, 210), p(120, 210)],
    whiteboard: [p(300, 190), p(350, 190)],
    window: [p(700, 190), p(860, 190), p(900, 215)],
    coffee: [p(935, 205), p(880, 205)],
    terminal: [p(962, 245), p(962, 290)],
    sofa: [p(905, 778), p(965, 778), p(1025, 778)],
    lounge: [p(150, 300), p(205, 300), p(260, 300), p(150, 350), p(205, 350), p(260, 350)],
  },
  crowd: [
    // Between the two desk rows, then along the bottom, then beside the boss queue.
    ...[120, 180, 240, 300, 360, 420, 480, 540, 600, 660, 720, 780, 840, 900].map((x) => p(x, 560)),
    ...[120, 180, 240, 300, 360, 420, 480, 540, 600, 660, 720, 780].map((x) => p(x, 765)),
    p(720, 372),
    p(780, 372),
    p(840, 372),
    p(900, 330),
  ],
  blocked: [
    FIXTURES.wall,
    r(0, 0, 14, 810),
    r(1068, 0, 12, 810),
    r(0, 800, 1080, 10),
    FIXTURES.bookshelf,
    FIXTURES.bossDesk,
    FIXTURES.globe,
    FIXTURES.coffeeNook,
    FIXTURES.serverRack,
    FIXTURES.terminalDesk,
    ...ROWS.flatMap((row) => COLS.map((col) => r(232 + col * 220, 425 + row * 192, 176, 84))),
    ...FIXTURES.plants,
    ...FIXTURES.lamps,
    FIXTURES.sofa,
    FIXTURES.sideTable,
    RACK_FOOTPRINT, // GitHub rack
    EASEL_FOOTPRINT, // workflow board (kept clear even while it is away)
  ],
  walkableExtra: [r(26, 128, 60, 30)], // door mat
};

const inside = (pt: Point, rc: Rect) =>
  pt.x >= rc.x && pt.x < rc.x + rc.w && pt.y >= rc.y && pt.y < rc.y + rc.h;

export const toTile = (pt: Point, layout: Layout = LAYOUT): Tile => ({
  x: Math.floor(pt.x / layout.cell),
  y: Math.floor(pt.y / layout.cell),
});

export const tileCenter = (t: Tile, layout: Layout = LAYOUT): Point => ({
  x: t.x * layout.cell + layout.cell / 2,
  y: t.y * layout.cell + layout.cell / 2,
});

export function walkableGrid(layout: Layout): boolean[][] {
  const cols = Math.ceil(layout.width / layout.cell);
  const rows = Math.ceil(layout.height / layout.cell);
  const grid = Array.from({ length: rows }, (_, y) =>
    Array.from({ length: cols }, (_, x) => {
      const c = tileCenter({ x, y }, layout);
      if (layout.walkableExtra.some((rc) => inside(c, rc))) return true;
      return !layout.blocked.some((rc) => inside(c, rc));
    }),
  );
  // Every named point must be reachable even if it sits on a cell edge.
  const named = [
    layout.door,
    ...layout.queue,
    ...layout.desks.map((d) => d.chair),
    ...Object.values(layout.spots).flat(),
  ];
  for (const pt of named) {
    const t = toTile(pt, layout);
    const row = grid[t.y];
    if (row) row[t.x] = true;
  }
  return grid;
}
