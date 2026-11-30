import type { RoomEvent } from '../../../src/shared/events';
import { parseStoredEvents } from '../../../src/shared/stored-event';

/** Replay shows the last 24 hours. */
export const HISTORY_MS = 24 * 60 * 60_000;
const PAGE = 10_000;
const MAX_PAGES = 5;

export const eventsUrl = (from: number, to: number) =>
  `/api/events?from=${from}&to=${to}&limit=${PAGE}`;

export interface Paged {
  readonly events: RoomEvent[];
  /** Timestamp to fetch the next page from, or null when done. */
  readonly next: number | null;
}

const isPage = (b: unknown): b is { events: unknown[]; truncated: unknown } =>
  !!b && typeof b === 'object' && Array.isArray((b as { events?: unknown }).events);

/**
 * Adds one /api/events page. Pages are ordered (at, insertion), so the next page starts at
 * the last timestamp and its first events at that time are the ones we already have.
 */
export function appendPage(have: readonly RoomEvent[], body: unknown): Paged {
  if (!isPage(body)) return { events: [...have], next: null };
  const page = parseStoredEvents(body.events);
  const lastAt = have[have.length - 1]?.at;
  const seen = lastAt === undefined ? 0 : have.filter((e) => e.at === lastAt).length;
  let skip = 0;
  while (skip < seen && page[skip]?.at === lastAt) skip++;
  const fresh = page.slice(skip);
  const events = [...have, ...fresh];
  const more = body.truncated === true && fresh.length > 0;
  return { events, next: more ? (events[events.length - 1]?.at ?? null) : null };
}

export interface History {
  /** Oldest first. */
  readonly events: RoomEvent[];
  /** False when there were more events than the page cap: the newest ones are missing. */
  readonly complete: boolean;
}

/** Loads stored events for [from, to], a few pages at most, and says if any were left out. */
export async function loadHistoryRange(from: number, to: number): Promise<History> {
  let paged: Paged = { events: [], next: from };
  for (let i = 0; i < MAX_PAGES && paged.next !== null; i++) {
    const res = await fetch(eventsUrl(paged.next, to));
    if (!res.ok) throw new Error(res.status === 503 ? 'History is off' : 'Could not load history');
    paged = appendPage(paged.events, await res.json());
  }
  return { events: paged.events, complete: paged.next === null };
}

/** Loads stored events for [from, to] from the server, a few pages at most. */
export async function loadHistory(from: number, to: number): Promise<RoomEvent[]> {
  return (await loadHistoryRange(from, to)).events;
}
