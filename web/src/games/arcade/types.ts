/**
 * Shared words for the arcade: which game, which control, which sound. Types and constants
 * only, so the office's games file can import them without the arcade's own code.
 */
export type GameId = 'merge' | 'dash' | 'squash';

export const GAME_IDS: readonly GameId[] = ['merge', 'dash', 'squash'];

export const GAME_NAMES: Readonly<Record<GameId, string>> = {
  merge: 'Merge Conflict',
  dash: 'Deploy Dash',
  squash: 'Bug Squash',
};

/** What a key, button or tap asks a game to do. */
export type Control = 'left' | 'right' | 'up' | 'down' | 'action';

/** What a game step wants heard (played through the office's synth, when sound is on). */
export type Sound = 'move' | 'score' | 'hit' | 'over';

/** A step of a pure game: the new state and the sounds it made. */
export interface Step<S> {
  readonly s: S;
  readonly sounds: readonly Sound[];
}

/** Every round is short: it ends by itself after three minutes at most. */
export const ROUND_MS = 180_000;

/** Calm speed (for reduced motion, or anyone who likes it slower): everything moves at 60%. */
export const CALM_FACTOR = 0.6;

export const speedOf = (calm: boolean): number => (calm ? CALM_FACTOR : 1);

/** A pseudo-random source in [0, 1): Math.random in play, fixed in tests. */
export type Rand = () => number;

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Two boxes overlap (touching edges do not count). */
export const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
