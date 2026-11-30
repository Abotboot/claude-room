import type { RoomEvent } from '../../shared/events';

export interface EventRange {
  readonly events: RoomEvent[];
  /** True when more events matched than the limit allowed. */
  readonly truncated: boolean;
}

/** A closed time range: from <= at <= to. */
export interface Span {
  readonly from: number;
  readonly to: number;
}

/** Repository for every RoomEvent the server accepts. */
export interface EventStore {
  readonly kind: 'sqlite' | 'jsonl';
  append(event: RoomEvent): void;
  /** Events with from <= at <= to, oldest first (insertion order for equal times). */
  range(from: number, to: number, limit?: number): EventRange;
  /**
   * Several ranges in one read, each like range() with the same limit. Optional: a store that
   * scans a file (JSONL) reads it once here instead of once per range.
   */
  ranges?(spans: readonly Span[], limit: number): EventRange[];
  /** Tool calls (tool_start events) per project with from <= at <= to. */
  toolCounts(from: number, to: number): Record<string, number>;
  /** Deletes events with at < olderThan; returns how many were removed. */
  prune(olderThan: number): number;
  close(): void;
}

export const DEFAULT_RANGE_LIMIT = 10_000;

/** Reads every span, in one pass when the store can (see EventStore.ranges). */
export function readSpans(store: EventStore, spans: readonly Span[], limit: number): EventRange[] {
  if (store.ranges) return store.ranges(spans, limit);
  return spans.map((s) => store.range(s.from, s.to, limit));
}
