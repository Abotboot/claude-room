import { createHash } from 'node:crypto';
import { HookPayloadSchema } from '../shared/events';

/**
 * Identifies one tool call by its name and exact input, so the PostToolUse of a call the boss
 * answered in the terminal ends only the screen request for that same call.
 */
export function toolCallKey(raw: unknown): string | null {
  const parsed = HookPayloadSchema.safeParse(raw);
  if (!parsed.success || !parsed.data.tool_name) return null;
  const { tool_name, tool_input } = parsed.data;
  return createHash('sha256')
    .update(JSON.stringify([tool_name, tool_input ?? null]))
    .digest('hex');
}

export interface InputDigest {
  readonly inputSha256: string;
  readonly inputLength: number;
}

/** sha256 and length of the exact tool input JSON, for the audit log (empty if unencodable). */
export function inputDigest(input: unknown): InputDigest {
  try {
    const json = JSON.stringify(input ?? null);
    return {
      inputSha256: createHash('sha256').update(json).digest('hex'),
      inputLength: json.length,
    };
  } catch {
    return { inputSha256: '', inputLength: 0 };
  }
}
