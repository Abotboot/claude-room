/** Colors from the Claude Room design kit. */
export const C = {
  bg: 0x1c1715,
  ink: 0x2a1d1a,
  inkSoft: 0x7a5a44,
  cream: 0xfbf3e2,
  ask: 0xd97757,
  error: 0xc4453a,
  ok: 0x7fcb64,
  warn: 0xd9a441,
  screenOff: 0x181e26,
  screenOn: 0x1e2830,
  screenDot: 0xc4453a,
  code: [0xe07a5f, 0x9ad1b5, 0xe8c37a, 0x7fa6d6, 0xd6a3e0] as const,
  led: 0x9be37f,
  steam: 0xfbf3e2,
  /** Whiteboard surface and its sticky notes (To do / Doing / Done). */
  board: 0xe9e1cc,
  boardLine: 0xc9bca2,
  notes: { todo: 0xd9a441, doing: 0xd97757, done: 0x7fcb64 },
} as const;

/** Shirt colors per project (tinted through the shirt mask). */
export const SHIRTS = [
  0x3e8e8a, 0xd97757, 0xd9a441, 0x8b6bb8, 0x6ba368, 0x4f7cac, 0xc46b8a, 0x8a9aa8,
] as const;

export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export const pickBy = <T>(list: readonly T[], seed: string): T =>
  list[hash(seed) % list.length] as T;
