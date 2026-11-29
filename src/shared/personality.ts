/**
 * Workers with personality: a lasting quirk per project (from a hash of its name) and a mood
 * that follows the real day. Pure; derived from data the room already has.
 */
import type { Agent } from './state';

export type BreakSpot = 'coffee' | 'sofa' | 'bookshelf' | 'window';

export interface Quirk {
  readonly id: string;
  readonly label: string;
  /** Where idle breaks usually go. */
  readonly favourite: BreakSpot;
}

export const QUIRKS: readonly Quirk[] = [
  { id: 'coffee', label: 'Coffee lover', favourite: 'coffee' },
  { id: 'napper', label: 'Power napper', favourite: 'sofa' },
  { id: 'bookworm', label: 'Bookworm', favourite: 'bookshelf' },
  { id: 'dreamer', label: 'Window gazer', favourite: 'window' },
];

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export const quirkOf = (project: string): Quirk =>
  QUIRKS[hash(`quirk:${project}`) % QUIRKS.length] as Quirk;

export type Mood = 'happy' | 'grumpy' | 'frustrated' | 'sleepy' | 'focused' | 'calm';

export const MOOD_TEXT: Readonly<Record<Mood, string>> = {
  happy: 'happy',
  grumpy: 'grumpy',
  frustrated: 'frustrated',
  sleepy: 'sleepy',
  focused: 'focused',
  calm: 'calm',
};

const HAPPY_MS = 10 * 60_000;
const GRUMPY_WINDOW_MS = 10 * 60_000;
const GOOD = new Set(['tests_pass', 'commit', 'push', 'build_ok', 'party']);

/** How the worker feels right now, from its stuck state, recent outcomes and the hour. */
export function moodOf(a: Pick<Agent, 'status' | 'stuck' | 'effect' | 'watch'>, now: number): Mood {
  if (a.stuck) return 'frustrated';
  const fails = a.watch.failTimes.filter((t) => now - t <= GRUMPY_WINDOW_MS).length;
  if (fails >= 2) return 'grumpy';
  if (a.effect && GOOD.has(a.effect.kind) && now - a.effect.at <= HAPPY_MS) return 'happy';
  const h = new Date(now).getHours();
  if (h >= 23 || h < 6) return 'sleepy';
  return a.status === 'working' ? 'focused' : 'calm';
}
