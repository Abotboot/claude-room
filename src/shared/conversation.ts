/**
 * An agent's conversation as the desk view shows it: your prompts, Claude's replies and the
 * tools it ran with how each ended. Read from the session transcript (JSONL). Text is
 * redacted and bounded; thinking blocks and tool output never leave the transcript. Pure.
 */
import { describeTool } from './labels';
import { redactSecrets } from './redact';

/** Characters kept of one message. */
export const MAX_TEXT = 2_000;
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

function userEntries(content: unknown, at: number, results: Map<string, boolean>): ConvEntry[] {
  if (typeof content === 'string')
    return isPrompt(content) && content.trim() ? [{ kind: 'you', at, text: clip(content) }] : [];
  if (!Array.isArray(content)) return [];
  const out: ConvEntry[] = [];
  for (const b of content) {
    if (!isObj(b)) continue;
    if (b.type === 'tool_result' && str(b.tool_use_id))
      results.set(b.tool_use_id as string, b.is_error !== true);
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
  const results = new Map<string, boolean>();
  for (const line of lines) {
    const row = parse(line);
    if (!row || row.isSidechain === true || row.isMeta === true || !isObj(row.message)) continue;
    const at = Date.parse(str(row.timestamp) ?? '') || 0;
    if (row.type === 'user') added.push(...userEntries(row.message.content, at, results));
    else if (row.type === 'assistant') added.push(...assistantEntries(row.message.content, at));
  }
  if (added.length === 0 && results.size === 0) return conv;
  const entries = [...conv.entries, ...added].map((e) =>
    e.kind === 'tool' && e.status === 'running' && results.has(e.id)
      ? { ...e, status: results.get(e.id) ? ('ok' as const) : ('fail' as const) }
      : e,
  );
  return { entries: entries.slice(-MAX_ENTRIES) };
}
