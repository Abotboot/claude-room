/**
 * What a world uses for anything its recipe leaves out: a plain, warm office close to the
 * painted one. Also the default lighting table per time of day. Pure.
 */
import { C, SHIRTS } from '../scene/palette';
import type { Theme } from '../scene/office-look';
import type { Figures, Lighting, World } from './recipe';

/**
 * Morning warm and low, day bright, evening orange lamps and a little shadow, night dark away
 * from the lamps and desks.
 */
export const DEFAULT_LIGHTING: Readonly<Record<Theme, Lighting>> = {
  morning: {
    ambient: 0xffd2a8,
    ambientStrength: 0.14,
    lampGlow: 0.15,
    windowLight: 0.3,
    shadow: 0,
  },
  day: { ambient: 0xffffff, ambientStrength: 0, lampGlow: 0, windowLight: 0.4, shadow: 0 },
  evening: {
    ambient: 0xff9a60,
    ambientStrength: 0.2,
    lampGlow: 0.55,
    windowLight: 0.15,
    shadow: 0.15,
  },
  night: {
    ambient: 0x2c3366,
    ambientStrength: 0.3,
    lampGlow: 0.85,
    windowLight: 0.05,
    shadow: 0.4,
  },
};

export const DEFAULT_SKY: Readonly<Record<Theme, readonly [number, number]>> = {
  morning: [0x9cc3e6, 0xf6c99a],
  day: [0x6fb1e8, 0xc4e2f6],
  evening: [0x4a3a7a, 0xf08a5a],
  night: [0x0b1026, 0x24305a],
};

/** What a world's people part leaves out: a mixed crowd in plain clothes. */
export const DEFAULT_FIGURES: Figures = {
  skins: [0xf2c49b, 0xe0ac7e, 0xc68642, 0x9a6440, 0x6b4428, 0xf6d7bf],
  hairColours: [0x7a4a2e, 0x3a2a24, 0xd9b26a, 0xa8482a, 0x8a8a8a, 0x5a3a2a],
  hairStyles: ['short', 'buzz', 'bun', 'long'],
  bottoms: [0x3e3a4a, 0x3a4a6a, 0x5a4a3a, 0x4a4a4a],
  pattern: 'plain',
  gear: 'none',
  accents: [0xd97757],
  helperTop: 0x4f8a8b,
};

export const DEFAULT_WORLD: World = {
  id: 'untitled',
  name: 'Untitled world',
  wall: { pattern: 'panels', base: 0xd9c4a0, accent: 0xc7ae86, trim: 0x7a5a44 },
  floor: { pattern: 'wood', base: 0xb98a5a, accent: 0xa3774b },
  window: { outside: 'city', frame: 0xf3ead8, sky: DEFAULT_SKY, light: 'sun', beam: null },
  desks: {
    top: 0xc79a66,
    front: 0x9c7046,
    style: 'legs',
    glow: 0x6fe0ff,
    rim: null,
    props: ['mug'],
  },
  chairs: { seat: 0x4f5b6b, frame: 0x2a2f38, edge: null },
  monitors: { frame: 0x2a2d33, edge: null, standby: null },
  plants: { pot: 0xc0643f, leaf: 0x4f9a4a, kind: 'leafy', glow: 0x9bff8f },
  signs: { main: 0xff4fa3, second: 0x3fe0ff },
  lamps: { pole: 0x3a3330, shade: 0xf0d79a, glow: 0xffd98a },
  shelves: { wood: 0x8a5a36, books: [0xc4453a, 0x4f7cac, 0xd9a441, 0x6ba368, 0x8b6bb8] },
  board: { frame: 0x9aa3ad, surface: C.board, lines: C.boardLine, text: C.inkSoft },
  rug: { pattern: 'stripes', base: 0x7a4a6e, accent: 0x9c6a8e },
  door: { wood: 0x8a5a36, handle: 0xe8c37a },
  clock: { face: 0xfbf3e2, rim: 0x3a3330 },
  machines: { body: 0x4a4f5a, light: 0x9be37f, rack: 'metal' },
  sofa: { base: 0x7a5a8a, cushion: 0x9a7aaa },
  extras: [],
  lighting: DEFAULT_LIGHTING,
  people: { shirts: SHIRTS, figures: null },
};
