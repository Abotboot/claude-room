import { chmodSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import type * as Sqlite from 'node:sqlite';
import { storedProject } from '../../shared/project';
import { parseStoredEvent, withoutDetail } from '../../shared/stored-event';
import { ensurePrivateDir } from '../audit';
import { DEFAULT_RANGE_LIMIT, type EventRange, type EventStore } from './types';

export type SqliteModule = typeof Sqlite;

/**
 * Loads node:sqlite when this Node has it (22.5+; unflagged from 22.13/23.4).
 * Returns null otherwise so callers can fall back to the JSONL store.
 */
export function loadSqlite(): SqliteModule | null {
  // Node prints "ExperimentalWarning: SQLite is an experimental feature" on first load,
  // which reads like an error on every start. Drop only that one warning.
  const emit = process.emitWarning;
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    const text = typeof warning === 'string' ? warning : warning.message;
    if (/SQLite/i.test(text)) return;
    (emit as (...a: unknown[]) => void).call(process, warning, ...rest);
  }) as typeof process.emitWarning;
  try {
    const mod = createRequire(import.meta.url)('node:sqlite') as SqliteModule;
    return typeof mod.DatabaseSync === 'function' ? mod : null;
  } catch {
    return null;
  } finally {
    process.emitWarning = emit;
  }
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at INTEGER NOT NULL,
    data TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS events_at ON events (at, id);
`;

export function openSqliteStore(sqlite: SqliteModule, file: string): EventStore {
  ensurePrivateDir(dirname(file));
  const db = new sqlite.DatabaseSync(file);
  // The history holds what agents did: readable by this user only.
  chmodSync(file, 0o600);
  db.exec('PRAGMA journal_mode = WAL;');
  // WAL + NORMAL is the usual pairing: safe after a crash, without a disk sync per event.
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec(SCHEMA);
  const insert = db.prepare('INSERT INTO events (at, data) VALUES (?, ?)');
  const select = db.prepare(
    'SELECT data FROM events WHERE at >= ? AND at <= ? ORDER BY at, id LIMIT ?',
  );
  const remove = db.prepare('DELETE FROM events WHERE at < ?');
  const counts = db.prepare(
    `SELECT json_extract(data, '$.project') AS project, json_extract(data, '$.cwd') AS cwd,
     COUNT(*) AS n FROM events
     WHERE at >= ? AND at <= ? AND json_extract(data, '$.kind') = 'tool_start'
     GROUP BY project, cwd`,
  );

  return {
    kind: 'sqlite',
    append(event) {
      insert.run(event.at, JSON.stringify(withoutDetail(event)));
    },
    range(from, to, limit = DEFAULT_RANGE_LIMIT): EventRange {
      const rows = select.all(from, to, limit + 1) as Array<{ data: string }>;
      const events = rows.slice(0, limit).flatMap((r) => {
        try {
          const e = parseStoredEvent(JSON.parse(r.data));
          return e ? [e] : [];
        } catch {
          return [];
        }
      });
      return { events, truncated: rows.length > limit };
    },
    toolCounts(from, to) {
      const rows = counts.all(from, to) as Array<{ project: unknown; cwd: unknown; n: unknown }>;
      // Old worktree events were filed under the worktree name: fold them into their repo.
      return rows.reduce<Record<string, number>>((out, r) => {
        if (typeof r.project !== 'string') return out;
        const name = storedProject(r.project, typeof r.cwd === 'string' ? r.cwd : '');
        return { ...out, [name]: (out[name] ?? 0) + Number(r.n) };
      }, {});
    },
    prune(olderThan) {
      return Number(remove.run(olderThan).changes);
    },
    close() {
      if (db.isOpen) db.close();
    },
  };
}
