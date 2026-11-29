/**
 * What a world uses for anything its recipe leaves out: a plain, warm office close to the
 * painted one. Also the default lighting table per time of day. Pure.
 */
import { SHIRTS } from '../scene/palette';
import type { Theme } from '../scene/office-look';
import type { Lighting, World } from './recipe';

/** Morning warm and low, day bright, evening orange lamps, night dark with lit lamps. */
export const DEFAULT_LIGHTING: Readonly<Record<Theme, Lighting>> = {
  morning: { ambient: 0xffd2a8, ambientStrength: 0.14, lampGlow: 0.15, windowLight: 0.3 },
  day: { ambient: 0xffffff, ambientStrength: 0, lampGlow: 0, windowLight: 0.4 },
  evening: { ambient: 0xff9a60, ambientStrength: 0.26, lampGlow: 0.55, windowLight: 0.15 },
  night: { ambient: 0x2c3366, ambientStrength: 0.5, lampGlow: 0.85, windowLight: 0.05 },
};

export const DEFAULT_SKY: Readonly<Record<Theme, readonly [number, number]>> = {
  morning: [0x9cc3e6, 0xf6c99a],
  day: [0x6fb1e8, 0xc4e2f6],
  evening: [0x4a3a7a, 0xf08a5a],
  night: [0x0b1026, 0x24305a],
};

export const DEFAULT_WORLD: World = {
  id: 'untitled',
  name: 'Untitled world',
  wall: { pattern: 'panels', base: 0xd9c4a0, accent: 0xc7ae86, trim: 0x7a5a44 },
  floor: { pattern: 'wood', base: 0xb98a5a, accent: 0xa3774b },
  window: { outside: 'city', frame: 0xf3ead8, sky: DEFAULT_SKY },
  desks: { top: 0xc79a66, front: 0x9c7046 },
  chairs: { seat: 0x4f5b6b, frame: 0x2a2f38 },
  monitors: { frame: 0x2a2d33 },
  plants: { pot: 0xc0643f, leaf: 0x4f9a4a },
  lamps: { pole: 0x3a3330, shade: 0xf0d79a, glow: 0xffd98a },
  shelves: { wood: 0x8a5a36, books: [0xc4453a, 0x4f7cac, 0xd9a441, 0x6ba368, 0x8b6bb8] },
  board: { frame: 0x9aa3ad },
  rug: { pattern: 'stripes', base: 0x7a4a6e, accent: 0x9c6a8e },
  door: { wood: 0x8a5a36, handle: 0xe8c37a },
  clock: { face: 0xfbf3e2, rim: 0x3a3330 },
  machines: { body: 0x4a4f5a, light: 0x9be37f },
  sofa: { base: 0x7a5a8a, cushion: 0x9a7aaa },
  extras: [],
  lighting: DEFAULT_LIGHTING,
  people: { shirts: SHIRTS },
};
