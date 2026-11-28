/**
 * What the boss sees before clicking Allow. Pure and defensive: the input is untrusted, so the
 * text shows every field, makes hidden characters visible and says when it had to be cut.
 */

/** Longest detail we show and audit. Anything longer is "truncated" and can only be denied. */
export const MAX_DETAIL = 4_000;
/** Longest one-line preview in the speech bubble (the card shows the full text). */
export const PREVIEW_MAX = 60;

export interface ApprovalDetail {
  readonly detail: string;
  /** True when the boss could not see everything: Allow is then refused everywhere. */
  readonly truncated: boolean;
}

/** Fields that say most about what happens, shown first when present. */
const FIRST_KEYS = ['command', 'file_path', 'notebook_path', 'path', 'url', 'query', 'pattern'];

/**
 * C0/C1 controls (except tab and newline), DEL, bidi overrides and isolates, zero-width
 * characters, line/paragraph separators and the BOM.
 */
// Hidden characters are exactly what this matches.
const HIDDEN = new RegExp(
  // eslint-disable-next-line no-control-regex
  '[\\u0000-\\u0008\\u000B-\\u001F\\u007F-\\u009F\\u061C\\u200B-\\u200F\\u2028-\\u202E\\u2060-\\u2069\\uFEFF]',
  'g',
);
const MANY_BREAKS = /\n{3,}/g;

const codePoint = (ch: string) =>
  `[U+${(ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}]`;

/** Shows hidden characters as [U+XXXX] and long runs of empty lines as a count. */
export function sanitizeDetail(text: string): string {
  return text
    .replace(HIDDEN, codePoint)
    .replace(MANY_BREAKS, (run) => `\n[${run.length} line breaks]\n`);
}

const valueText = (value: unknown): string =>
  typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));

function rawDetail(tool: string, input: unknown): string | null {
  if (!input || typeof input !== 'object') return tool;
  const record = input as Record<string, unknown>;
  if (tool === 'Bash' && typeof record.command === 'string' && record.command) {
    return record.command;
  }
  const keys = Object.keys(record);
  const ordered = [
    ...FIRST_KEYS.filter((k) => keys.includes(k)),
    ...keys.filter((k) => !FIRST_KEYS.includes(k)),
  ];
  if (ordered.length === 0) return tool;
  try {
    return ordered.map((k) => `${k}: ${valueText(record[k])}`).join('\n');
  } catch {
    return null;
  }
}

/** The full command (Bash) or every field of the tool input, capped and made visible. */
export function approvalDetail(tool: string, input: unknown): ApprovalDetail {
  const raw = rawDetail(tool, input);
  if (raw === null) return { detail: tool, truncated: true };
  const text = sanitizeDetail(raw);
  return text.length > MAX_DETAIL
    ? { detail: `${text.slice(0, MAX_DETAIL)}…`, truncated: true }
    : { detail: text, truncated: false };
}

/** One line for the speech bubble: the tool and the start of the detail. */
export function previewOf(tool: string, detail: string): string {
  const line = `${tool}: ${detail.replace(/\s+/g, ' ').trim()}`;
  return line.length > PREVIEW_MAX ? `${line.slice(0, PREVIEW_MAX)}…` : line;
}
