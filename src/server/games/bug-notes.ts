/**
 * Games add-on, Bug Hunt: what failed, per failure id, kept in memory only (the coin file never
 * holds text from agent work). Filled from live events, and once at start from the stored
 * events behind the bugs still open, so the cards still say what failed after a restart.
 */
import { bugNote, type BugNote, type BugView } from '../../shared/bug-hunt';
import type { Failure } from '../../shared/coin-ledger';
import { MAX_FAILURES } from '../../shared/coin-ledger';
import { failureId } from '../../shared/coin-rules';
import type { RoomEvent } from '../../shared/events';
import { daySpans } from '../level-tracker';
import { readSpans, type EventStore } from '../store/types';

const DAY_LIMIT = 50_000;

export interface BugNotes {
  add(event: RoomEvent): void;
  /** Fills the notes of these bugs from the stored events (oldest bug to now). */
  backfill(open: readonly Failure[], store: EventStore | null, now: number, floor: number): void;
  view(bugs: readonly Failure[]): readonly BugView[];
}

const idOf = (e: RoomEvent): string | null =>
  e.kind === 'tool_fail' && e.activity?.tool
    ? failureId({
        sessionId: e.sessionId,
        agentId: e.agentId,
        at: e.at,
        tool: e.activity.tool,
        step: e.activity.label,
      })
    : null;

export function createBugNotes(max = MAX_FAILURES): BugNotes {
  const notes = new Map<string, BugNote>();
  const put = (id: string, note: BugNote) => {
    notes.delete(id);
    notes.set(id, note);
    for (const old of notes.keys()) {
      if (notes.size <= max) break;
      notes.delete(old);
    }
  };
  const add = (e: RoomEvent) => {
    const id = idOf(e);
    const note = id ? bugNote(e) : null;
    if (id && note) put(id, note);
  };
  return {
    add,
    backfill(open, store, now, floor) {
      const wanted = new Set(open.filter((f) => !notes.has(f.id)).map((f) => f.id));
      if (!store || wanted.size === 0) return;
      const from = Math.max(floor, Math.min(...open.map((f) => f.at)));
      for (const day of readSpans(store, daySpans(from, now), DAY_LIMIT))
        for (const e of day.events) if (wanted.has(idOf(e) ?? '')) add(e);
    },
    view: (bugs) =>
      bugs.map((f) => {
        const note = notes.get(f.id);
        return {
          id: f.id,
          at: f.at,
          fixed: f.fixed,
          agent: note?.agent ?? null,
          project: note?.project ?? null,
          text: note?.text ?? null,
        };
      }),
  };
}
