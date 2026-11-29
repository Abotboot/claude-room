/**
 * An agent's conversation as the desk view shows it: your prompts, Claude's replies and the
 * tools it ran with how each ended. Read from the session transcript (JSONL). Text is
 * redacted and bounded; thinking blocks and tool output never leave the transcript. Pure.
 */
import { describeTool } from './labels';
import { redactSecrets } from './redact';

/** Characters kept of one message (the drawer folds long ones behind "Show all"). */
export const MAX_TEXT = 8_000;
/** Characters kept of a failed tool's error line. */
export const MAX_ERROR = 200;
/** Entries kept (the latest). */
export const MAX_ENTRIES = 300;

export type ToolStatus = 'running' | 'ok' | 'fail';

export type ConvEntry =
  | { readonly kind: 'you'; readonly at: number; readonly text: string }
  | { readonly kind: 'claude'; readonly at: number; readonly text: string }
  | {
      readonly kind: 'tool';
      readonly at: number;
      readonly id: string;
      readonly label: string;
      readonly status: ToolStatus;
      /** First line of what went wrong (failed tools only), secrets masked. */
      readonly error?: string;
    };

export interface Conversation {
  readonly entries: readonly ConvEntry[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

export const emptyConversation = (): Conversation => ({ entries: [] });

/** Redacts first, so a cut never leaves half a secret; keeps line breaks. */
function clip(text: string): string {
  const clean = redactSecrets(text.slice(0, MAX_TEXT * 2)).trim();
  return clean.length <= MAX_TEXT ? clean : `${clean.slice(0, MAX_TEXT)}…`;
}

function parse(line: string): Obj | null {
  try {
    const row: unknown = JSON.parse(line);
    return isObj(row) ? row : null;
  } catch {
    return null;
  }
}

/** Typed prompts only: slash-command wrappers and other tagged lines start with "<". */
const isPrompt = (text: string): boolean => !text.trimStart().startsWith('<');

/** How a tool call ended: ok, or failed with its first error line (if any). */
interface Result {
  readonly ok: boolean;
  readonly error: string | null;
}

const resultText = (content: unknown): string => {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((b) => (isObj(b) && b.type === 'text' && typeof b.text === 'string' ? b.text : ''))
    .join('\n');
};

/**
 * The line that says what went wrong. "Exit code 1" alone says little, so the next line joins
 * it. Tags Claude Code wraps errors in are dropped.
 */
export function errorLine(content: unknown): string | null {
  const lines = resultText(content)
    .slice(0, 4_000)
    .replace(/<\/?[a-z_]+>/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const [first, second] = lines;
  if (!first) return null;
  const line = /^exit code \d+$/i.test(first) && second ? `${first} · ${second}` : first;
  const masked = redactSecrets(line);
  return masked.length <= MAX_ERROR ? masked : `${masked.slice(0, MAX_ERROR)}…`;
}

function userEntries(content: unknown, at: number, results: Map<string, Result>): ConvEntry[] {
  if (typeof content === 'string')
    return isPrompt(content) && content.trim() ? [{ kind: 'you', at, text: clip(content) }] : [];
  if (!Array.isArray(content)) return [];
  const out: ConvEntry[] = [];
  for (const b of content) {
    if (!isObj(b)) continue;
    if (b.type === 'tool_result' && str(b.tool_use_id)) {
      const ok = b.is_error !== true;
      results.set(b.tool_use_id as string, { ok, error: ok ? null : errorLine(b.content) });
    }
    else if (b.type === 'text' && str(b.text) && isPrompt(b.text as string))
      out.push({ kind: 'you', at, text: clip(b.text as string) });
  }
  return out;
}

function assistantEntries(content: unknown, at: number): ConvEntry[] {
  if (!Array.isArray(content)) return [];
  const out: ConvEntry[] = [];
  for (const b of content) {
    if (!isObj(b)) continue;
    if (b.type === 'text' && str(b.text) && (b.text as string).trim())
      out.push({ kind: 'claude', at, text: clip(b.text as string) });
    else if (b.type === 'tool_use' && str(b.id) && str(b.name))
      out.push({
        kind: 'tool',
        at,
        id: b.id as string,
        label: describeTool(b.name as string, b.input).label,
        status: 'running',
      });
  }
  return out;
}

/** Folds transcript lines into the conversation. Never mutates `conv`. */
export function feedConversation(conv: Conversation, lines: readonly string[]): Conversation {
  const added: ConvEntry[] = [];
  const results = new Map<string, Result>();
  for (const line of lines) {
    const row = parse(line);
    if (!row || row.isSidechain === true || row.isMeta === true || !isObj(row.message)) continue;
    const at = Date.parse(str(row.timestamp) ?? '') || 0;
    if (row.type === 'user') added.push(...userEntries(row.message.content, at, results));
    else if (row.type === 'assistant') added.push(...assistantEntries(row.message.content, at));
  }
  if (added.length === 0 && results.size === 0) return conv;
  const entries = [...conv.entries, ...added].map((e): ConvEntry => {
    const r = e.kind === 'tool' && e.status === 'running' ? results.get(e.id) : undefined;
    if (!r || e.kind !== 'tool') return e;
    if (r.ok) return { ...e, status: 'ok' };
    return r.error ? { ...e, status: 'fail', error: r.error } : { ...e, status: 'fail' };
  });
  return { entries: entries.slice(-MAX_ENTRIES) };
}
