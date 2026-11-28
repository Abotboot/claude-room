/** One place for every color in the room, so a theme (or real sprites) can replace it later. */
export const C = {
  bg: 0x1f1a17,
  floorA: 0xc9a074,
  floorB: 0xbf9569,
  floorLine: 0xa97f56,
  wall: 0xeadcc4,
  wallShade: 0xd9c7a8,
  baseboard: 0x7c5b41,
  deskTop: 0xa8744b,
  deskFront: 0x7f5434,
  monitorFrame: 0x2b2d42,
  screenOff: 0x1b2130,
  screenOn: 0x14202e,
  code: [0x7ee787, 0x79c0ff, 0xffa657, 0xd2a8ff, 0xe6edf3] as const,
  chair: 0x3d4a5c,
  bossDesk: 0x6b4226,
  bossFront: 0x4d2e19,
  accent: 0xd97757,
  rug: 0xd97757,
  shelf: 0x6b4226,
  books: [0xc0392b, 0x2e86de, 0x27ae60, 0xf1c40f, 0x8e44ad, 0xe67e22] as const,
  rack: 0x3a3f4b,
  led: 0x3ddc84,
  ledOff: 0x1e5c3a,
  sky: 0x9cc9e3,
  skyLow: 0xf4c095,
  city: 0x5b6c8a,
  frame: 0x8a6a4f,
  board: 0xf8f8f2,
  ink: [0x2e86de, 0xc0392b, 0x27ae60] as const,
  coffee: 0x444444,
  coffeeLight: 0xe74c3c,
  sofa: 0x7a9e7e,
  sofaDark: 0x5f8263,
  pot: 0xb5651d,
  leaf: 0x4f8a4b,
  leafLight: 0x6fb36a,
  door: 0x8b5e3c,
  shadow: 0x000000,
  text: 0x2b2118,
  bubble: 0xfffaf2,
  bubbleLine: 0x3b2f26,
  ask: 0xd97757,
  error: 0xc0392b,
  smoke: 0x9a9a9a,
} as const;

export const SHIRTS = [
  0x4a90d9, 0xd97757, 0x5cb85c, 0x9b59b6, 0xe8b93c, 0x1abc9c, 0xe74c8c, 0x7f8c8d,
] as const;
export const SKINS = [0xf2c9a0, 0xe0ac7e, 0xc68863, 0x8d5a3b, 0xf5d5b8] as const;
export const HAIRS = [
  0x2b1d14, 0x5a3825, 0xa0522d, 0xd8b26e, 0x1c1c1c, 0x8e8e8e, 0xb5442a,
] as const;

export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export const pickBy = <T>(list: readonly T[], seed: string): T =>
  list[hash(seed) % list.length] as T;
