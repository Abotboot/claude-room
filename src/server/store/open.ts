import { join } from 'node:path';
import { roomDir } from '../../cli/paths';
import { openJsonlStore } from './jsonl';
import { loadSqlite, openSqliteStore, type SqliteModule } from './sqlite';
import type { EventStore } from './types';

/** How long events are kept. Older ones are pruned when the store opens. */
export const RETENTION_MS = 30 * 24 * 60 * 60_000;

export const eventStorePath = (kind: EventStore['kind'], dir = roomDir()): string =>
  join(dir, kind === 'sqlite' ? 'events.db' : 'events.jsonl');

export interface OpenStoreOptions {
  /** Defaults to CLAUDE_ROOM_HOME or ~/.claude-room. */
  dir?: string;
  /** Inject the sqlite module; null forces the JSONL fallback. */
  sqlite?: SqliteModule | null;
  now?: () => number;
}

/** Opens the event store (SQLite when available, else JSONL) and prunes old events. */
export function openEventStore(opts: OpenStoreOptions = {}): EventStore {
  const dir = opts.dir ?? roomDir();
  const sqlite = opts.sqlite === undefined ? loadSqlite() : opts.sqlite;
  const store = sqlite
    ? openSqliteStore(sqlite, eventStorePath('sqlite', dir))
    : openJsonlStore(eventStorePath('jsonl', dir));
  store.prune((opts.now ?? Date.now)() - RETENTION_MS);
  return store;
}
