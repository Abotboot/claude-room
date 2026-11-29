import type { RoomEvent } from '../../shared/events';

export interface EventRange {
  readonly events: RoomEvent[];
  /** True when more events matched than the limit allowed. */
  readonly truncated: boolean;
}

/** Repository for every RoomEvent the server accepts. */
export interface EventStore {
  readonly kind: 'sqlite' | 'jsonl';
  append(event: RoomEvent): void;
  /** Events with from <= at <= to, oldest first (insertion order for equal times). */
  range(from: number, to: number, limit?: number): EventRange;
  /** Tool calls (tool_start events) per project with from <= at <= to. */
  toolCounts(from: number, to: number): Record<string, number>;
  /** Deletes events with at < olderThan; returns how many were removed. */
  prune(olderThan: number): number;
  close(): void;
}

export const DEFAULT_RANGE_LIMIT = 10_000;
