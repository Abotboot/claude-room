import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { ensurePrivateDir, replacePrivateFile } from '../audit';
import type { RoomEvent } from '../../shared/events';
import { parseStoredEvent, withoutDetail } from '../../shared/stored-event';
import { DEFAULT_RANGE_LIMIT, type EventRange, type EventStore } from './types';

/**
 * Fallback store for Node versions without node:sqlite: one JSON event per line,
 * append-only. Reads scan the file; lines that fail validation are skipped.
 */
export function openJsonlStore(file: string): EventStore {
  ensurePrivateDir(dirname(file));

  const readAll = (): RoomEvent[] => {
    if (!existsSync(file)) return [];
    return readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line) => {
        if (!line) return [];
        try {
          const e = parseStoredEvent(JSON.parse(line));
          return e ? [e] : [];
        } catch {
          return [];
        }
      });
  };

  /** Events in [from, to], oldest first; stable sort keeps insertion order for equal times. */
  const pick = (all: readonly RoomEvent[], from: number, to: number, limit: number) => {
    const hits = all.filter((e) => e.at >= from && e.at <= to).sort((a, b) => a.at - b.at);
    return { events: hits.slice(0, limit), truncated: hits.length > limit };
  };

  return {
    kind: 'jsonl',
    append(event) {
      appendFileSync(file, `${JSON.stringify(withoutDetail(event))}\n`, { mode: 0o600 });
    },
    range(from, to, limit = DEFAULT_RANGE_LIMIT): EventRange {
      return pick(readAll(), from, to, limit);
    },
    ranges(spans, limit): EventRange[] {
      if (spans.length === 0) return [];
      const all = readAll();
      return spans.map((s) => pick(all, s.from, s.to, limit));
    },
    toolCounts(from, to) {
      const out: Record<string, number> = {};
      for (const e of readAll())
        if (e.kind === 'tool_start' && e.at >= from && e.at <= to)
          out[e.project] = (out[e.project] ?? 0) + 1;
      return out;
    },
    prune(olderThan) {
      const all = readAll();
      const keep = all.filter((e) => e.at >= olderThan);
      if (keep.length === all.length) return 0;
      replacePrivateFile(file, keep.map((e) => `${JSON.stringify(e)}\n`).join(''));
      return all.length - keep.length;
    },
    close() {
      // Nothing held open.
    },
  };
}
