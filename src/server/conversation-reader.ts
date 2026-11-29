/**
 * Serves an agent's conversation from its transcript. Files are followed incrementally (only
 * new bytes are parsed), only paths inside the projects root are opened, and a poll with the
 * size the page already has costs one stat.
 */
import { open, stat } from 'node:fs/promises';
import {
  emptyConversation,
  feedConversation,
  type Conversation,
  type ConvEntry,
} from '../shared/conversation';
import { splitLines, safeTranscriptPath } from './transcript-tailer';

/** On first open, only the end of a big transcript is read. */
const INITIAL_BYTES = 2 * 1024 * 1024;
/** Most bytes read per request; the rest comes on the next poll. */
const STEP_BYTES = 4 * 1024 * 1024;
/** Conversations kept in memory (the page shows one at a time). */
const MAX_OPEN = 8;

export type ConversationReply =
  | { readonly size: number; readonly unchanged: true }
  | { readonly size: number; readonly entries: readonly ConvEntry[] };

interface Followed {
  readonly offset: number;
  /** Bytes after the last newline, waiting for the rest of their line. */
  readonly rest: Buffer;
  /** The first read started mid-file: drop everything up to the first newline. */
  readonly skipping: boolean;
  readonly conv: Conversation;
}

const NEWLINE = 0x0a;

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

export function createConversationReader(root: string) {
  const followed = new Map<string, Followed>();

  const remember = (file: string, f: Followed) => {
    followed.delete(file);
    followed.set(file, f);
    while (followed.size > MAX_OPEN) {
      const oldest = followed.keys().next().value;
      if (oldest === undefined) break;
      followed.delete(oldest);
    }
  };

  /** null when the path is not a transcript inside the root. */
  async function read(path: string, since: number | null): Promise<ConversationReply | null> {
    const file = await safeTranscriptPath(root, path);
    if (!file) return null;
    const { size } = await stat(file);
    const known = followed.get(file);
    if (since === size && known?.offset === size) return { size, unchanged: true };
    const start = Math.max(0, size - INITIAL_BYTES);
    let f: Followed =
      known && known.offset <= size
        ? known
        : { offset: start, rest: Buffer.alloc(0), skipping: start > 0, conv: emptyConversation() };
    if (f.offset < size) {
      const chunk = await readRange(file, f.offset, Math.min(STEP_BYTES, size - f.offset));
      let data = Buffer.concat([f.rest, chunk]);
      let skipping = f.skipping;
      if (skipping) {
        const nl = data.indexOf(NEWLINE);
        if (nl >= 0) skipping = false;
        data = nl < 0 ? Buffer.alloc(0) : data.subarray(nl + 1);
      }
      // Only whole lines are decoded, so a chunk ending mid-character is never garbled.
      const last = data.lastIndexOf(NEWLINE);
      const whole = last < 0 ? '' : data.subarray(0, last + 1).toString('utf8');
      f = {
        offset: f.offset + chunk.length,
        rest: Buffer.from(data.subarray(last + 1)),
        skipping,
        conv: feedConversation(f.conv, splitLines('', whole).lines),
      };
    }
    remember(file, f);
    return { size: f.offset, entries: f.conv.entries };
  }

  return { read };
}
