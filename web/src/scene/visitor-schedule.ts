/** When visitors drop by. Decided by the clock, so every tab sees the same visitors. Pure. */
import type { Theme } from './office-look';

/** Visitors that come by on the clock. */
export type ScheduledKind = 'cat' | 'pigeon' | 'cleaner' | 'mail';
/** The plumber (an agent is stuck) and the client (an office party) come when called. */
export type VisitorKind = ScheduledKind | 'plumber' | 'client';

interface Rule {
  /** Each slot of this length rolls once. */
  readonly slotMs: number;
  /** One slot in this many has a visit. */
  readonly oneIn: number;
  /** How long the visit lasts, from the start of the slot. */
  readonly stayMs: number;
  readonly daylightOnly: boolean;
}

export const VISITOR_RULES: Readonly<Record<ScheduledKind, Rule>> = {
  cat: { slotMs: 30 * 60_000, oneIn: 3, stayMs: 30 * 60_000, daylightOnly: false },
  pigeon: { slotMs: 10 * 60_000, oneIn: 4, stayMs: 3 * 60_000, daylightOnly: false },
  cleaner: { slotMs: 60 * 60_000, oneIn: 4, stayMs: 60_000, daylightOnly: true },
  mail: { slotMs: 2 * 60 * 60_000, oneIn: 3, stayMs: 90_000, daylightOnly: true },
};

export const isScheduled = (kind: VisitorKind): kind is ScheduledKind => kind in VISITOR_RULES;

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export function visitorPresent(kind: ScheduledKind, now: number, theme: Theme): boolean {
  const rule = VISITOR_RULES[kind];
  if (rule.daylightOnly && theme !== 'morning' && theme !== 'day') return false;
  const slot = Math.floor(now / rule.slotMs);
  if (hash(`${kind}:${slot}`) % rule.oneIn !== 0) return false;
  return now - slot * rule.slotMs < rule.stayMs;
}
