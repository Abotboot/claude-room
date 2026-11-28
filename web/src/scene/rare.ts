/** Rare office moments: when they happen. Pure (no Pixi, no DOM). */
import type { Agent } from '../../../src/shared/state';

/** About one arrival in this many flickers the lights. */
export const FLICKER_ONE_IN = 100;
const PIZZA_HOUR = 21;
const PIZZA_AFTER_MS = 3 * 60 * 60_000;

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export const flickerOnArrival = (agentId: string): boolean =>
  hash(`flicker:${agentId}`) % FLICKER_ONE_IN === 0;

export const dayKey = (t: number): string => {
  const d = new Date(t);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Pizza night: after 9 pm, someone working for 3 hours or more, once a day. */
export function pizzaDue(
  agents: readonly Pick<Agent, 'createdAt' | 'status'>[],
  now: number,
  lastPizzaDay: string | null,
): boolean {
  if (new Date(now).getHours() < PIZZA_HOUR || lastPizzaDay === dayKey(now)) return false;
  return agents.some((a) => a.status === 'working' && now - a.createdAt >= PIZZA_AFTER_MS);
}

export const KONAMI = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a',
] as const;

/** One key of the secret code; `pos` is how much of it was typed so far. */
export function konamiStep(pos: number, key: string): { pos: number; done: boolean } {
  const k = key.length === 1 ? key.toLowerCase() : key;
  if (k === KONAMI[pos]) {
    const next = pos + 1;
    return next === KONAMI.length ? { pos: 0, done: true } : { pos: next, done: false };
  }
  // A repeated first key keeps the start (↑↑↑↓↓… still works).
  if (pos === 2 && k === 'ArrowUp') return { pos: 2, done: false };
  return { pos: k === KONAMI[0] ? 1 : 0, done: false };
}
