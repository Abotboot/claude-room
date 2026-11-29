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

export const RUG_PATTERNS = ['plain', 'stripes', 'diamonds'] as const;
export type RugPattern = (typeof RUG_PATTERNS)[number];

/** Little things drawn and animated by code on top of the room. */
export const EXTRAS = ['blinking-lights', 'steam', 'floating-screens', 'fireplace-glow'] as const;
export type Extra = (typeof EXTRAS)[number];

/** How a time of day is lit. Strengths run from 0 (none) to 1 (full). */
export interface LightingRecipe {
  /** Colour the whole room leans toward (multiplied in). */
  readonly ambient?: ColourRef;
  readonly ambientStrength?: number;
  /** How strongly lamps (and a fireplace) glow. */
  readonly lampGlow?: number;
  /** How much light falls on the floor under the window. */
  readonly windowLight?: number;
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
  };
  readonly desks?: { readonly top?: ColourRef; readonly front?: ColourRef };
  readonly chairs?: { readonly seat?: ColourRef; readonly frame?: ColourRef };
  readonly monitors?: { readonly frame?: ColourRef };
  readonly plants?: { readonly pot?: ColourRef; readonly leaf?: ColourRef };
  readonly lamps?: {
    readonly pole?: ColourRef;
    readonly shade?: ColourRef;
    readonly glow?: ColourRef;
  };
  readonly shelves?: { readonly wood?: ColourRef; readonly books?: readonly ColourRef[] };
  readonly board?: { readonly frame?: ColourRef };
  readonly rug?: {
    readonly pattern?: RugPattern;
    readonly base?: ColourRef;
    readonly accent?: ColourRef;
  };
  readonly door?: { readonly wood?: ColourRef; readonly handle?: ColourRef };
  readonly clock?: { readonly face?: ColourRef; readonly rim?: ColourRef };
  /** The coffee counter, server rack, terminal desk and globe stand. */
  readonly machines?: { readonly body?: ColourRef; readonly light?: ColourRef };
  readonly sofa?: { readonly base?: ColourRef; readonly cushion?: ColourRef };
  readonly extras?: readonly Extra[];
  readonly lighting?: Partial<Readonly<Record<Theme, LightingRecipe>>>;
  /** Shirt colours for the people, one picked per project. */
  readonly people?: { readonly shirts?: readonly ColourRef[] };
}

/** A colour as a number (0xrrggbb). */
export type Rgb = number;

export interface Lighting {
  readonly ambient: Rgb;
  readonly ambientStrength: number;
  readonly lampGlow: number;
  readonly windowLight: number;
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
  };
  readonly desks: { readonly top: Rgb; readonly front: Rgb };
  readonly chairs: { readonly seat: Rgb; readonly frame: Rgb };
  readonly monitors: { readonly frame: Rgb };
  readonly plants: { readonly pot: Rgb; readonly leaf: Rgb };
  readonly lamps: { readonly pole: Rgb; readonly shade: Rgb; readonly glow: Rgb };
  readonly shelves: { readonly wood: Rgb; readonly books: readonly Rgb[] };
  readonly board: { readonly frame: Rgb };
  readonly rug: { readonly pattern: RugPattern; readonly base: Rgb; readonly accent: Rgb };
  readonly door: { readonly wood: Rgb; readonly handle: Rgb };
  readonly clock: { readonly face: Rgb; readonly rim: Rgb };
  readonly machines: { readonly body: Rgb; readonly light: Rgb };
  readonly sofa: { readonly base: Rgb; readonly cushion: Rgb };
  readonly extras: readonly Extra[];
  readonly lighting: Readonly<Record<Theme, Lighting>>;
  readonly people: { readonly shirts: readonly Rgb[] };
}
