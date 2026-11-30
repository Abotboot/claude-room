/**
 * The office level (see shared/levels.ts), counted on this computer from the event store.
 * The first start counts the whole stored history, so an existing office opens at the level
 * its work earned; after that every accepted event is added live and the counts are saved now
 * and then to a private file. The page can only read it (GET /api/level).
 */
import { readFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import type { RoomEvent } from '../shared/events';
import {
  emptyAcc,
  foldLevel,
  levelView,
  parseTally,
  type LevelAcc,
  type LevelTally,
  type LevelView,
} from '../shared/levels';
import { replacePrivateFile } from './audit';
import { send } from './http';
import { readSpans, type EventStore, type Span } from './store/types';

/** Saves at most this often while counts keep growing. */
export const LEVEL_SAVE_MS = 30_000;
/** The first count reads this far back: everything the store keeps. */
export const BACKFILL_DAYS = 31;
/** Most events read for one day. */
const DAY_LIMIT = 50_000;
const DAY_MS = 24 * 60 * 60_000;

export interface LevelTracker {
  add(event: RoomEvent): void;
  view(): LevelView;
  /** Saves pending changes once a while has passed since the last save (the server's tick). */
  tick(): void;
  /** Writes pending changes now (on close). */
  flush(): void;
}

export interface LevelTrackerOptions {
  readonly file: string | null;
  readonly store: EventStore | null;
  readonly now: () => number;
  /** GitHub in the office is on: merged pull requests count. */
  readonly github: boolean;
}

function loadTally(file: string | null): LevelTally | null {
  if (!file) return null;
  try {
    return parseTally(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return null;
  }
}

/** Day-sized spans from `from` to `to`, so a busy month never sits in memory at once. */
export function daySpans(from: number, to: number): Span[] {
  const out: Span[] = [];
  for (let start = from; start <= to; start += DAY_MS)
    out.push({ from: start, to: Math.min(to, start + DAY_MS - 1) });
  return out;
}

/** Counts the stored events after the tally (all of them for a new tally). */
export function catchUp(
  acc: LevelAcc,
  store: EventStore | null,
  now: number,
  github: boolean,
): LevelAcc {
  if (!store) return acc;
  const from = acc.tally.until > 0 ? acc.tally.until + 1 : now - BACKFILL_DAYS * DAY_MS;
  if (from > now) return acc;
  return readSpans(store, daySpans(from, now), DAY_LIMIT).reduce(
    (a, day) => foldLevel(a, day.events, github),
    acc,
  );
}

export function createLevelTracker(opts: LevelTrackerOptions): LevelTracker {
  const { now, github } = opts;
  const saved = loadTally(opts.file);
  let acc: LevelAcc = emptyAcc(saved ?? undefined);
  let dirty = saved === null;
  let warned = false;
  try {
    acc = catchUp(acc, opts.store, now(), github);
    dirty = dirty || acc.tally !== saved;
  } catch (err) {
    // The level starts from what was saved; the live office keeps going.
    process.emitWarning(`claude-room: level history read failed: ${String(err)}`);
  }
  let savedAt = now();

  const save = () => {
    if (!opts.file || !dirty) return;
    try {
      replacePrivateFile(opts.file, JSON.stringify(acc.tally));
      dirty = false;
      savedAt = now();
    } catch (err) {
      if (!warned) process.emitWarning(`claude-room: level file write failed: ${String(err)}`);
      warned = true;
    }
  };

  return {
    add(event) {
      acc = foldLevel(acc, [event], github);
      dirty = true;
    },
    view: () => levelView(acc.tally, github),
    tick() {
      if (dirty && now() - savedAt >= LEVEL_SAVE_MS) save();
    },
    flush: save,
  };
}

/** GET /api/level: read-only, this computer only (the caller checks the viewer). */
export function handleLevel(tracker: LevelTracker, res: ServerResponse): void {
  send(res, 200, tracker.view());
}
