import { Assets, Rectangle, Texture, type TextureSource } from 'pixi.js';
import type { HatName } from '../../../src/shared/models';
import type { Theme } from './office-look';
import type { VisitorKind } from './visitor-schedule';

/** Row order of every character sheet (see design: "one row per animation"). */
export const ANIMS = {
  idle: { row: 0, frames: 4, fps: 3 },
  walk_down: { row: 1, frames: 6, fps: 10 },
  walk_left: { row: 2, frames: 6, fps: 10 },
  walk_right: { row: 3, frames: 6, fps: 10 },
  walk_up: { row: 4, frames: 6, fps: 10 },
  sit_typing: { row: 5, frames: 4, fps: 8 },
  reading: { row: 6, frames: 4, fps: 3 },
  at_terminal: { row: 7, frames: 4, fps: 6 },
  look_window: { row: 8, frames: 4, fps: 2 },
  asking: { row: 9, frames: 4, fps: 4 },
  foot_tap: { row: 10, frames: 4, fps: 6 },
  sleeping: { row: 11, frames: 4, fps: 2 },
  coffee: { row: 12, frames: 6, fps: 4 },
  celebrate: { row: 13, frames: 6, fps: 8 },
  error: { row: 14, frames: 6, fps: 6 },
  carry_down: { row: 15, frames: 6, fps: 10 },
  carry_left: { row: 16, frames: 6, fps: 10 },
  carry_right: { row: 17, frames: 6, fps: 10 },
  carry_up: { row: 18, frames: 6, fps: 10 },
} as const;

export type AnimName = keyof typeof ANIMS;

/** Row order of the courier sheet (32×48 frames, 6 columns). */
export const COURIER_ANIMS = {
  idle: { row: 0, frames: 4, fps: 3 },
  walk_down: { row: 1, frames: 6, fps: 10 },
  walk_left: { row: 2, frames: 6, fps: 10 },
  walk_right: { row: 3, frames: 6, fps: 10 },
  walk_up: { row: 4, frames: 6, fps: 10 },
  drop_off: { row: 5, frames: 6, fps: 6 },
} as const;
export type CourierAnim = keyof typeof COURIER_ANIMS;

/** Row order of every visitor sheet: 32×48 frames, the last row is the visitor's own action. */
export const VISITOR_ANIMS = {
  idle: { row: 0, frames: 4, fps: 4 },
  walk_down: { row: 1, frames: 6, fps: 10 },
  walk_left: { row: 2, frames: 6, fps: 10 },
  walk_right: { row: 3, frames: 6, fps: 10 },
  walk_up: { row: 4, frames: 6, fps: 10 },
  action: { row: 5, frames: 6, fps: 6 },
} as const;
export type VisitorAnim = keyof typeof VISITOR_ANIMS;
export type VisitorFrames = Readonly<Record<VisitorAnim, readonly Texture[]>>;
export type CourierFrames = Readonly<Record<CourierAnim, readonly Texture[]>>;
export type Frames = Readonly<Record<AnimName, readonly Texture[]>>;
export type { HatName };

/** The frames one person is drawn with: body, and the shirt mask (none for helpers). */
export interface Skin {
  readonly frames: Frames;
  readonly mask: Frames | null;
}

/** Where a drawn world's people come from (see worlds/people-sheets.ts); null: the painted ones. */
export interface PeopleSource {
  skinFor(agentId: string, helper: boolean): Skin | null;
  /** Everyone not in `live` has left the room: their drawn frames may be freed. */
  keep(live: ReadonlySet<string>): void;
}

export interface SpriteSet {
  readonly agent: Frames;
  readonly agentMask: Frames;
  readonly junior: Frames;
  readonly hats: Readonly<Record<HatName, Frames>>;
  readonly courier: CourierFrames;
  readonly visitors: Readonly<Record<VisitorKind, VisitorFrames>>;
  readonly frameW: number;
  readonly frameH: number;
  readonly juniorH: number;
  /** The time of day the page opens on; its painted room is loaded up front. */
  readonly firstTheme: Theme;
  /** The painted room for a time of day; the others load the first time they show. */
  readonly office: (theme: Theme) => Promise<Texture>;
}

const BASE = './assets';

type Rows = Readonly<Record<string, { readonly row: number; readonly frames: number }>>;

function sliceRows<K extends string>(
  source: TextureSource,
  rows: Rows,
  w: number,
  h: number,
): Record<K, Texture[]> {
  return Object.fromEntries(
    Object.entries(rows).map(([name, a]) => [
      name,
      Array.from(
        { length: a.frames },
        (_, i) => new Texture({ source, frame: new Rectangle(i * w, a.row * h, w, h) }),
      ),
    ]),
  ) as Record<K, Texture[]>;
}

/** A sheet of the standard character layout (ANIMS rows), cut into frames. */
export const slice = (source: TextureSource, w: number, h: number): Frames =>
  sliceRows<AnimName>(source, ANIMS, w, h);

async function load(path: string): Promise<Texture> {
  const tex = await Assets.load<Texture>(`${BASE}/${path}`);
  tex.source.scaleMode = 'nearest';
  return tex;
}

export async function loadSprites(firstTheme: Theme): Promise<SpriteSet> {
  const [
    agent,
    mask,
    junior,
    crown,
    cap,
    headband,
    courier,
    first,
    cat,
    pigeon,
    cleaner,
    plumber,
    mail,
    client,
  ] = await Promise.all([
    load('sprites/agent-neutral.png'),
    load('sprites/agent-mask.png'),
    load('sprites/junior.png'),
    load('sprites/hat-crown.png'),
    load('sprites/hat-cap.png'),
    load('sprites/hat-headband.png'),
    load('sprites/courier.png'),
    load(`office-${firstTheme}.png`),
    load('sprites/visitor-cat.png'),
    load('sprites/visitor-pigeon.png'),
    load('sprites/visitor-window_cleaner.png'),
    load('sprites/visitor-plumber.png'),
    load('sprites/visitor-mail_carrier.png'),
    load('sprites/visitor-client.png'),
  ]);
  const W = 32;
  const H = 48;
  const JH = 40;
  return {
    agent: slice(agent.source, W, H),
    agentMask: slice(mask.source, W, H),
    junior: slice(junior.source, W, JH),
    hats: {
      crown: slice(crown.source, W, H),
      cap: slice(cap.source, W, H),
      headband: slice(headband.source, W, H),
    },
    courier: sliceRows<CourierAnim>(courier.source, COURIER_ANIMS, W, H),
    visitors: {
      cat: sliceRows<VisitorAnim>(cat.source, VISITOR_ANIMS, W, H),
      pigeon: sliceRows<VisitorAnim>(pigeon.source, VISITOR_ANIMS, W, H),
      cleaner: sliceRows<VisitorAnim>(cleaner.source, VISITOR_ANIMS, W, H),
      plumber: sliceRows<VisitorAnim>(plumber.source, VISITOR_ANIMS, W, H),
      mail: sliceRows<VisitorAnim>(mail.source, VISITOR_ANIMS, W, H),
      client: sliceRows<VisitorAnim>(client.source, VISITOR_ANIMS, W, H),
    },
    frameW: W,
    frameH: H,
    juniorH: JH,
    firstTheme,
    office: (theme) =>
      theme === firstTheme ? Promise.resolve(first) : load(`office-${theme}.png`),
  };
}

/** Sub-texture of a larger texture (used to cut desk fronts out of the office background). */
export const cut = (tex: Texture, x: number, y: number, w: number, h: number): Texture =>
  new Texture({ source: tex.source, frame: new Rectangle(x, y, w, h) });
