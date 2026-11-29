/**
 * Tails Claude Code transcripts (session JSONL files) named by hook payloads.
 * transcript_path is untrusted: only regular *.jsonl files that really live
 * under the projects root (after resolving symlinks) are ever opened.
 * Each file is read incrementally from a stored byte offset, debounced.
 */
import { open, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { parseTranscriptLine } from '../shared/transcript';
import {
  applyTranscriptLine,
  emptyTranscript,
  metaOf,
  type AgentMeta,
  type TranscriptAcc,
} from '../shared/transcript-meta';

export const DEFAULT_DEBOUNCE_MS = 500;
/** On the first read of a big file, only its tail is parsed. */
export const DEFAULT_INITIAL_BYTES = 4 * 1024 * 1024;
export const DEFAULT_MAX_FILES = 64;
const CHUNK_BYTES = 1024 * 1024;
const MAX_LINE_BYTES = 4 * 1024 * 1024;
const NEWLINE = 0x0a;

export interface TranscriptTailerOptions {
  /** Usually ~/.claude/projects. */
  root: string;
  onMeta: (sessionId: string, meta: AgentMeta) => void;
  debounceMs?: number;
  initialBytes?: number;
  maxFiles?: number;
}

export interface TranscriptTailer {
  /** A hook said this session's transcript may have grown. */
  notify(sessionId: string, transcriptPath: string): void;
  /** Run all pending reads now and wait for them (tests, shutdown). */
  flush(): Promise<void>;
  /** The transcript a hook last named for this session (unchecked: resolve it safely). */
  pathFor(sessionId: string): string | null;
  /** Bytes consumed so far for a path (0 when unknown). */
  offsetOf(transcriptPath: string): number;
  close(): void;
}

interface FileState {
  readonly sessionId: string;
  readonly offset: number;
  readonly leftover: Buffer;
  /** Drop bytes until the next newline (after a tail start or an oversized line). */
  readonly skipping: boolean;
  readonly acc: TranscriptAcc;
  readonly lastMeta: string;
}

export function splitLines(rest: string, chunk: string): { lines: string[]; rest: string } {
  const parts = (rest + chunk).split('\n');
  const tail = parts.pop() ?? '';
  const lines = parts.map((l) => l.replace(/\r$/, '')).filter((l) => l.length > 0);
  return { lines, rest: tail };
}

const inside = (root: string, p: string): boolean => {
  const rel = relative(root, p);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel) && !rel.startsWith(sep);
};

/** Resolves to a safe real path, or null for anything outside the root. */
export async function safeTranscriptPath(root: string, candidate: string): Promise<string | null> {
  if (!candidate || !isAbsolute(candidate) || !candidate.endsWith('.jsonl')) return null;
  if (!inside(resolve(root), resolve(candidate))) return null;
  try {
    const [realRoot, realFile] = await Promise.all([realpath(root), realpath(candidate)]);
    if (!inside(realRoot, realFile)) return null;
    return (await stat(realFile)).isFile() ? realFile : null;
  } catch {
    return null;
  }
}

async function readRange(file: string, from: number, length: number): Promise<Buffer> {
  const fh = await open(file, 'r');
  try {
    const buf = Buffer.alloc(length);
    const { bytesRead } = await fh.read(buf, 0, length, from);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

/** Pure step: fold one chunk of bytes into the file state. */
export function consumeChunk(s: FileState, chunk: Buffer): FileState {
  let data = s.leftover.length ? Buffer.concat([s.leftover, chunk]) : chunk;
  if (s.skipping) {
    const nl = data.indexOf(NEWLINE);
    if (nl < 0) return { ...s, offset: s.offset + chunk.length, leftover: Buffer.alloc(0) };
    data = data.subarray(nl + 1);
  }
  const last = data.lastIndexOf(NEWLINE);
  const complete = last < 0 ? '' : data.subarray(0, last + 1).toString('utf8');
  const rest = data.subarray(last + 1);
  const acc = splitLines('', complete).lines.reduce(
    (a, l) => applyTranscriptLine(a, parseTranscriptLine(l)),
    s.acc,
  );
  const tooLong = rest.length > MAX_LINE_BYTES;
  return {
    ...s,
    acc,
    offset: s.offset + chunk.length,
    leftover: tooLong ? Buffer.alloc(0) : Buffer.from(rest),
    skipping: tooLong,
  };
}

const EMPTY_META = JSON.stringify(metaOf(emptyTranscript()));

const freshState = (sessionId: string, offset: number): FileState => ({
  sessionId,
  offset,
  leftover: Buffer.alloc(0),
  skipping: offset > 0,
  acc: emptyTranscript(),
  lastMeta: EMPTY_META,
});

export function createTranscriptTailer(opts: TranscriptTailerOptions): TranscriptTailer {
  const debounceMs = opts.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const initialBytes = opts.initialBytes ?? DEFAULT_INITIAL_BYTES;
  const maxFiles = opts.maxFiles ?? DEFAULT_MAX_FILES;
  const files = new Map<string, FileState>();
  const pending = new Map<string, { sessionId: string; timer: NodeJS.Timeout | null }>();
  const running = new Map<string, Promise<void>>();
  /** Latest transcript path per session, oldest first (bounded like the files). */
  const sessions = new Map<string, string>();
  let closed = false;

  function remember(key: string, s: FileState) {
    files.delete(key);
    files.set(key, s);
    while (files.size > maxFiles) {
      const oldest = files.keys().next().value;
      if (oldest === undefined) break;
      files.delete(oldest);
    }
  }

  async function readFile(key: string, sessionId: string): Promise<void> {
    const real = await safeTranscriptPath(opts.root, key);
    if (!real || closed) return;
    const size = (await stat(real)).size;
    const known = files.get(key);
    let s =
      known && known.sessionId === sessionId && known.offset <= size
        ? known
        : freshState(sessionId, Math.max(0, size - initialBytes));
    while (s.offset < size && !closed) {
      const chunk = await readRange(real, s.offset, Math.min(CHUNK_BYTES, size - s.offset));
      if (chunk.length === 0) break;
      s = consumeChunk(s, chunk);
    }
    const meta = metaOf(s.acc);
    const json = JSON.stringify(meta);
    const changed = json !== s.lastMeta;
    remember(key, { ...s, lastMeta: json });
    if (changed && !closed) opts.onMeta(sessionId, meta);
  }

  function run(key: string) {
    const job = pending.get(key);
    pending.delete(key);
    if (!job || closed) return;
    if (job.timer) clearTimeout(job.timer);
    const prev = running.get(key) ?? Promise.resolve();
    const next = prev
      .then(() => readFile(key, job.sessionId))
      .catch(() => undefined) // unreadable or vanished file: try again on the next hook
      .finally(() => {
        if (running.get(key) === next) running.delete(key);
      });
    running.set(key, next);
  }

  return {
    notify(sessionId, transcriptPath) {
      if (closed || typeof transcriptPath !== 'string' || !isAbsolute(transcriptPath)) return;
      const key = resolve(transcriptPath);
      sessions.delete(sessionId);
      sessions.set(sessionId, key);
      while (sessions.size > maxFiles) {
        const oldest = sessions.keys().next().value;
        if (oldest === undefined) break;
        sessions.delete(oldest);
      }
      const existing = pending.get(key);
      if (existing) {
        pending.set(key, { ...existing, sessionId });
        return;
      }
      const timer = setTimeout(() => run(key), debounceMs);
      timer.unref();
      pending.set(key, { sessionId, timer });
    },
    async flush() {
      for (const key of [...pending.keys()]) run(key);
      await Promise.all([...running.values()]);
    },
    pathFor: (sessionId) => sessions.get(sessionId) ?? null,
    offsetOf: (transcriptPath) => files.get(resolve(transcriptPath))?.offset ?? 0,
    close() {
      closed = true;
      for (const job of pending.values()) if (job.timer) clearTimeout(job.timer);
      pending.clear();
    },
  };
}
