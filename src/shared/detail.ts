import { z } from 'zod';
import { redactSecrets } from './redact';

/** Max characters kept per text field (each side of an edit, a written file, a command). */
export const DETAIL_CAP = 2_048;
/** Max edits kept from one MultiEdit call. */
export const MAX_EDITS = 4;
/** Max characters kept for a file path or a command description. */
const SHORT_CAP = 300;
/** Input longer than this is cut before redaction so a huge payload stays cheap to scan. */
const SCAN_CAP = DETAIL_CAP * 4;

export interface EditPair {
  readonly oldText: string;
  readonly newText: string;
}

/** What a character was really doing, shown in the monitor zoom. Always capped and redacted. */
export type ToolDetail =
  | {
      readonly kind: 'edit';
      readonly file: string;
      readonly edits: readonly EditPair[];
      readonly truncated: boolean;
    }
  | {
      readonly kind: 'write';
      readonly file: string;
      readonly content: string;
      readonly truncated: boolean;
    }
  | {
      readonly kind: 'bash';
      readonly command: string;
      readonly description: string | null;
      readonly truncated: boolean;
    };

const EditInput = z.object({
  file_path: z.string().min(1),
  old_string: z.string(),
  new_string: z.string(),
});
const MultiEditInput = z.object({
  file_path: z.string().min(1),
  edits: z.array(z.object({ old_string: z.string(), new_string: z.string() })).min(1),
});
const WriteInput = z.object({ file_path: z.string().min(1), content: z.string() });
const BashInput = z.object({ command: z.string().min(1), description: z.string().optional() });

interface Clipped {
  readonly text: string;
  readonly cut: boolean;
}

/** Redact first (on a generous slice), then cap, so a secret on the boundary is never half shown. */
function clip(raw: string, cap = DETAIL_CAP): Clipped {
  const clean = redactSecrets(raw.length > SCAN_CAP ? raw.slice(0, SCAN_CAP) : raw);
  return clean.length > cap
    ? { text: clean.slice(0, cap), cut: true }
    : { text: clean, cut: false };
}

const short = (raw: string): string => clip(raw, SHORT_CAP).text;

function editDetail(
  file: string,
  pairs: ReadonlyArray<{ old_string: string; new_string: string }>,
): ToolDetail {
  const kept = pairs
    .slice(0, MAX_EDITS)
    .map((p) => [clip(p.old_string), clip(p.new_string)] as const);
  return {
    kind: 'edit',
    file: short(file),
    edits: kept.map(([o, n]) => ({ oldText: o.text, newText: n.text })),
    truncated: pairs.length > MAX_EDITS || kept.some(([o, n]) => o.cut || n.cut),
  };
}

type Extractor = (input: unknown) => ToolDetail | null;

const EXTRACTORS: Record<string, Extractor> = {
  Edit: (input) => {
    const p = EditInput.safeParse(input);
    return p.success ? editDetail(p.data.file_path, [p.data]) : null;
  },
  MultiEdit: (input) => {
    const p = MultiEditInput.safeParse(input);
    return p.success ? editDetail(p.data.file_path, p.data.edits) : null;
  },
  Write: (input) => {
    const p = WriteInput.safeParse(input);
    if (!p.success) return null;
    const content = clip(p.data.content);
    return {
      kind: 'write',
      file: short(p.data.file_path),
      content: content.text,
      truncated: content.cut,
    };
  },
  Bash: (input) => {
    const p = BashInput.safeParse(input);
    if (!p.success) return null;
    const command = clip(p.data.command);
    return {
      kind: 'bash',
      command: command.text,
      description: p.data.description ? short(p.data.description) : null,
      truncated: command.cut,
    };
  },
};

/** Pull a capped, redacted detail out of untrusted hook tool_input. Null when there is nothing to show. */
export function extractDetail(tool: string, input: unknown): ToolDetail | null {
  const extract = EXTRACTORS[tool];
  return extract ? extract(input) : null;
}
