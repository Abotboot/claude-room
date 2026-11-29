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

/** Longest raw text we look at; anything longer cannot be shown in full anyway. */
const MAX_RAW = MAX_DETAIL * 4;
/** Longest tool name we show. */
const MAX_TOOL = 100;

/**
 * A whitelist: letters, digits, punctuation, symbols, the ASCII space and newline. Everything
 * else (controls, tabs, other spaces, bidi and zero-width marks, combining marks, unassigned
 * and private-use code points) is shown as [U+XXXX], so the text cannot pretend to be another.
 */
const VISIBLE = /^[\p{L}\p{N}\p{P}\p{S} \n]$/u;
/** Letters and symbols that draw nothing at all (Braille blank, Hangul fillers). */
const BLANK_LOOKING = new Set([0x2800, 0x3164, 0x115f, 0x1160, 0xffa0]);
/** Two or more lines holding nothing but whitespace. */
const BLANK_RUN = /(?:^|\n)((?:[^\S\n]*\n){1,}[^\S\n]*)(?=\n)/gu;
/** Long runs of spaces push the rest of a line out of view. */
const SPACE_RUN = / {16,}/g;

const codePoint = (ch: string) =>
  `[U+${(ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}]`;

const isVisible = (ch: string) => VISIBLE.test(ch) && !BLANK_LOOKING.has(ch.codePointAt(0) ?? 0);

function collapseBlankLines(text: string): string {
  return text.replace(BLANK_RUN, (whole, run: string) => {
    const lines = run.split('\n').length;
    if (lines < 2) return whole;
    return `${whole.startsWith('\n') ? '\n' : ''}[${lines} blank lines]`;
  });
}

/** Shows hidden characters as [U+XXXX] and long blank stretches as a count. */
export function sanitizeDetail(text: string): string {
  const collapsed = collapseBlankLines(text).replace(SPACE_RUN, (r) => `[${r.length} spaces]`);
  let out = '';
  for (const ch of collapsed) out += isVisible(ch) ? ch : codePoint(ch);
  return out;
}

/** The tool name, made visible the same way and capped. */
export function sanitizeTool(tool: string): string {
  let shown = '';
  for (const ch of tool) shown += ch !== '\n' && isVisible(ch) ? ch : codePoint(ch);
  return shown.length > MAX_TOOL ? `${shown.slice(0, MAX_TOOL)}…` : shown;
}

const valueText = (value: unknown): string =>
  typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));

const fieldLines = (record: Record<string, unknown>, keys: readonly string[]) =>
  keys.map((k) => `${k}: ${valueText(record[k])}`);

function rawDetail(tool: string, input: unknown): string | null {
  if (input === undefined || input === null) return tool;
  if (typeof input !== 'object' || Array.isArray(input)) {
    try {
      return JSON.stringify(input) ?? tool;
    } catch {
      return null;
    }
  }
  const record = input as Record<string, unknown>;
  if (tool === 'Bash' && typeof record.command === 'string' && record.command) {
    // Every field but the description: sandbox, background and timeout flags matter.
    const rest = Object.keys(record).filter((k) => k !== 'command' && k !== 'description');
    try {
      return [record.command, ...fieldLines(record, rest)].join('\n');
    } catch {
      return null;
    }
  }
  const keys = Object.keys(record);
  const ordered = [
    ...FIRST_KEYS.filter((k) => keys.includes(k)),
    ...keys.filter((k) => !FIRST_KEYS.includes(k)),
  ];
  if (ordered.length === 0) return tool;
  try {
    return fieldLines(record, ordered).join('\n');
  } catch {
    return null;
  }
}

/** The full command (Bash) or every field of the tool input, capped and made visible. */
export function approvalDetail(tool: string, input: unknown): ApprovalDetail {
  const raw = rawDetail(tool, input);
  if (raw === null) return { detail: sanitizeTool(tool), truncated: true };
  const text = sanitizeDetail(raw.slice(0, MAX_RAW));
  return text.length > MAX_DETAIL || raw.length > MAX_RAW
    ? { detail: `${text.slice(0, MAX_DETAIL)}…`, truncated: true }
    : { detail: text, truncated: false };
}

/** One line for the speech bubble: the tool and the start of the detail. */
export function previewOf(tool: string, detail: string): string {
  const line = `${tool}: ${detail.replace(/\s+/g, ' ').trim()}`;
  return line.length > PREVIEW_MAX ? `${line.slice(0, PREVIEW_MAX)}…` : line;
}
