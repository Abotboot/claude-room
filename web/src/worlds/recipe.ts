/**
 * A world recipe: one small data file describes a whole office (the room and its people), and
 * code draws it. Recipes are TypeScript data bundled at build time, never fetched or evaluated.
 * Every part is optional: a missing or unknown part falls back to a sensible default (see
 * validate.ts), so a half-written world still draws. Pure: no DOM, no Pixi.
 */
import type { Theme } from '../scene/office-look';

/** A colour: '#rrggbb', or the name of a colour in the recipe's palette. */
export type ColourRef = string;

export const WALL_PATTERNS = ['panels', 'planks', 'brick', 'neon-grid', 'plain', 'logs'] as const;
export type WallPattern = (typeof WALL_PATTERNS)[number];

export const FLOOR_PATTERNS = ['tiles', 'wood', 'carpet', 'grid', 'metal'] as const;
export type FloorPattern = (typeof FLOOR_PATTERNS)[number];

export const OUTSIDES = ['city', 'stars-planet', 'forest-snow', 'rain-neon'] as const;
export type Outside = (typeof OUTSIDES)[number];

/** Plain, stripes, diamonds, or deck plates (riveted steel plates with a hazard-striped edge). */
export const RUG_PATTERNS = ['plain', 'stripes', 'diamonds', 'deck'] as const;
export type RugPattern = (typeof RUG_PATTERNS)[number];

/**
 * Little things drawn and animated by code on top of the room. The fireplace, the status panel
 * and the big neon sign share the free wall between the whiteboard and the clock: pick one.
 */
export const EXTRAS = [
  'blinking-lights',
  'steam',
  'floating-screens',
  'fireplace-glow',
  'status-lights',
  'neon-signs',
  'cables',
  'hazard-trim',
] as const;
export type Extra = (typeof EXTRAS)[number];

/** Desks on legs (wood, metal), or hovering consoles with a glow underneath. */
export const DESK_STYLES = ['legs', 'hover'] as const;
export type DeskStyle = (typeof DESK_STYLES)[number];

/**
 * One small thing on each desk beside the worker, picked in turn by desk number: a mug, a
 * candle, a pinecone, a book, an energy can, a neon figurine, a coil of cable, a ration pack,
 * a plant pod or a tool.
 */
export const DESK_PROPS = [
  'mug',
  'candle',
  'pinecone',
  'book',
  'can',
  'figurine',
  'coil',
  'ration',
  'pod',
  'tool',
] as const;
export type DeskProp = (typeof DESK_PROPS)[number];

/** The server rack in the top-right corner: a metal rack, or a wooden cabinet. */
export const RACK_STYLES = ['metal', 'wood'] as const;
export type RackStyle = (typeof RACK_STYLES)[number];

/** What falls on the floor under the window: sunlight, or bands of neon from the signs outside. */
export const WINDOW_LIGHTS = ['sun', 'neon'] as const;
export type WindowLight = (typeof WINDOW_LIGHTS)[number];

/** Leafy pot plants, or alien plants: curling stems with glowing bulbs. */
export const PLANT_KINDS = ['leafy', 'alien'] as const;
export type PlantKind = (typeof PLANT_KINDS)[number];

/** How hair is cut: short (as painted), buzz (cropped close), bun (tied up top), long (to the shoulders). */
export const HAIR_STYLES = ['short', 'buzz', 'bun', 'long'] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

/** What is printed on the shirt (in the shirt's own colour, a shade darker). */
export const TOP_PATTERNS = ['plain', 'stripes', 'check', 'zip'] as const;
export type TopPattern = (typeof TOP_PATTERNS)[number];

/**
 * What the people of a world wear on top of their clothes: a helmet with a visor (space), a
 * beanie and scarf (cold), a glowing visor and jacket trim (neon), or nothing.
 */
export const GEARS = ['none', 'helmet', 'winter', 'neon'] as const;
export type Gear = (typeof GEARS)[number];

/** How a time of day is lit. Strengths run from 0 (none) to 1 (full). */
export interface LightingRecipe {
  /** Colour the whole room leans toward (multiplied in). */
  readonly ambient?: ColourRef;
  readonly ambientStrength?: number;
  /** How strongly lamps (and a fireplace) glow. */
  readonly lampGlow?: number;
  /** How much light falls on the floor under the window. */
  readonly windowLight?: number;
  /**
   * How much darker the room gets away from its lights (lamps, desks, the fire): about 0.4 at
   * night, 0.15 in the evening, 0 by day. The pools of light round each lamp stay lit.
   */
  readonly shadow?: number;
}

export interface WorldRecipe {
  /** Short and stable: lowercase letters, digits and dashes (it goes in ?world= and storage). */
  readonly id: string;
  /** Shown in the settings picker. */
  readonly name: string;
  /** Named colours the parts can refer to. */
  readonly palette?: Readonly<Record<string, string>>;
  readonly wall?: {
    readonly pattern?: WallPattern;
    readonly base?: ColourRef;
    readonly accent?: ColourRef;
    /** The skirting board along the bottom of the wall. */
    readonly trim?: ColourRef;
  };
  readonly floor?: {
    readonly pattern?: FloorPattern;
    readonly base?: ColourRef;
    readonly accent?: ColourRef;
  };
  readonly window?: {
    readonly outside?: Outside;
    readonly frame?: ColourRef;
    /** Sky colours per time of day, top then bottom. */
    readonly sky?: Partial<Readonly<Record<Theme, readonly [ColourRef, ColourRef]>>>;
    /** What the window throws on the floor (sun by default). */
    readonly light?: WindowLight;
    /** The colour of the sunbeam (the bottom of the sky if left out). */
    readonly beam?: ColourRef;
  };
  readonly desks?: {
    readonly top?: ColourRef;
    readonly front?: ColourRef;
    readonly style?: DeskStyle;
    /** The light strip of a hovering desk and the glow under it. */
    readonly glow?: ColourRef;
    /** A thin light along the desk top's front edge that stays lit after dark (none if left out). */
    readonly rim?: ColourRef;
    /** One prop per desk, taken in turn by desk number. */
    readonly props?: readonly DeskProp[];
  };
  readonly chairs?: {
    readonly seat?: ColourRef;
    readonly frame?: ColourRef;
    /** A thin light line round the chair back, so heads stand out from it (none if left out). */
    readonly edge?: ColourRef;
  };
  readonly monitors?: {
    readonly frame?: ColourRef;
    /** A 1px lighter edge round the bezel, so it parts from a dark desk (none if left out). */
    readonly edge?: ColourRef;
    /** The faint colour of a screen nobody is using (near black if left out). */
    readonly standby?: ColourRef;
  };
  readonly plants?: {
    readonly pot?: ColourRef;
    readonly leaf?: ColourRef;
    readonly kind?: PlantKind;
    /** The bulbs of an alien plant (they light up after dark). */
    readonly glow?: ColourRef;
  };
  /** The neon sign's two tube colours (with the 'neon-signs' extra). */
  readonly signs?: { readonly main?: ColourRef; readonly second?: ColourRef };
  readonly lamps?: {
    readonly pole?: ColourRef;
    readonly shade?: ColourRef;
    readonly glow?: ColourRef;
  };
  readonly shelves?: { readonly wood?: ColourRef; readonly books?: readonly ColourRef[] };
  /** The whiteboard: its frame, writing surface, column lines and the column titles. */
  readonly board?: {
    readonly frame?: ColourRef;
    readonly surface?: ColourRef;
    readonly lines?: ColourRef;
    readonly text?: ColourRef;
  };
  readonly rug?: {
    readonly pattern?: RugPattern;
    readonly base?: ColourRef;
    readonly accent?: ColourRef;
  };
  readonly door?: { readonly wood?: ColourRef; readonly handle?: ColourRef };
  readonly clock?: { readonly face?: ColourRef; readonly rim?: ColourRef };
  /** The coffee counter, server rack, terminal desk and globe stand. */
  readonly machines?: {
    readonly body?: ColourRef;
    readonly light?: ColourRef;
    readonly rack?: RackStyle;
  };
  readonly sofa?: { readonly base?: ColourRef; readonly cushion?: ColourRef };
  readonly extras?: readonly Extra[];
  readonly lighting?: Partial<Readonly<Record<Theme, LightingRecipe>>>;
  /**
   * The people. `shirts` is one colour per project (the character editor still wins). Anything
   * else here draws the people by code: each one picks a skin tone, hair and trousers from these
   * lists by its own id (the same agent always looks the same). Without them, the painted
   * Classic people are used.
   */
  readonly people?: {
    readonly shirts?: readonly ColourRef[];
    readonly skins?: readonly ColourRef[];
    readonly hairColours?: readonly ColourRef[];
    readonly hairStyles?: readonly HairStyle[];
    readonly bottoms?: readonly ColourRef[];
    readonly pattern?: TopPattern;
    readonly gear?: Gear;
    /** Scarf, beanie, visor or trim colours, one picked per person. */
    readonly accents?: readonly ColourRef[];
    /** Shirt colour of the helpers (subagents). */
    readonly helperTop?: ColourRef;
  };
}

/** How the people of a drawn world are drawn (null in World.people: the painted people). */
export interface Figures {
  readonly skins: readonly Rgb[];
  readonly hairColours: readonly Rgb[];
  readonly hairStyles: readonly HairStyle[];
  readonly bottoms: readonly Rgb[];
  readonly pattern: TopPattern;
  readonly gear: Gear;
  readonly accents: readonly Rgb[];
  readonly helperTop: Rgb;
}

/** A colour as a number (0xrrggbb). */
export type Rgb = number;

export interface Lighting {
  readonly ambient: Rgb;
  readonly ambientStrength: number;
  readonly lampGlow: number;
  readonly windowLight: number;
  readonly shadow: number;
}

/** A recipe after checking: every part present, every colour a number. */
export interface World {
  readonly id: string;
  readonly name: string;
  readonly wall: {
    readonly pattern: WallPattern;
    readonly base: Rgb;
    readonly accent: Rgb;
    readonly trim: Rgb;
  };
  readonly floor: { readonly pattern: FloorPattern; readonly base: Rgb; readonly accent: Rgb };
  readonly window: {
    readonly outside: Outside;
    readonly frame: Rgb;
    readonly sky: Readonly<Record<Theme, readonly [Rgb, Rgb]>>;
    readonly light: WindowLight;
    readonly beam: Rgb | null;
  };
  readonly desks: {
    readonly top: Rgb;
    readonly front: Rgb;
    readonly style: DeskStyle;
    readonly glow: Rgb;
    readonly rim: Rgb | null;
    readonly props: readonly DeskProp[];
  };
  readonly chairs: { readonly seat: Rgb; readonly frame: Rgb; readonly edge: Rgb | null };
  readonly monitors: {
    readonly frame: Rgb;
    readonly edge: Rgb | null;
    readonly standby: Rgb | null;
  };
  readonly plants: {
    readonly pot: Rgb;
    readonly leaf: Rgb;
    readonly kind: PlantKind;
    readonly glow: Rgb;
  };
  readonly signs: { readonly main: Rgb; readonly second: Rgb };
  readonly lamps: { readonly pole: Rgb; readonly shade: Rgb; readonly glow: Rgb };
  readonly shelves: { readonly wood: Rgb; readonly books: readonly Rgb[] };
  readonly board: {
    readonly frame: Rgb;
    readonly surface: Rgb;
    readonly lines: Rgb;
    readonly text: Rgb;
  };
  readonly rug: { readonly pattern: RugPattern; readonly base: Rgb; readonly accent: Rgb };
  readonly door: { readonly wood: Rgb; readonly handle: Rgb };
  readonly clock: { readonly face: Rgb; readonly rim: Rgb };
  readonly machines: { readonly body: Rgb; readonly light: Rgb; readonly rack: RackStyle };
  readonly sofa: { readonly base: Rgb; readonly cushion: Rgb };
  readonly extras: readonly Extra[];
  readonly lighting: Readonly<Record<Theme, Lighting>>;
  readonly people: { readonly shirts: readonly Rgb[]; readonly figures: Figures | null };
}
