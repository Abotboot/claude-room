/** Keep hook payloads small: we never need tool output, and only the start of big inputs. */
export const MAX_FIELD = 4_000;

export function shrinkPayload(payload: unknown): unknown {
  if (!payload || typeof payload !== 'object') return payload;
  const { tool_response: _drop, ...rest } = payload as Record<string, unknown>;
  const input = rest.tool_input;
  if (!input || typeof input !== 'object') return rest;
  const shrunk = Object.fromEntries(
    Object.entries(input as Record<string, unknown>).map(([k, v]) => [
      k,
      typeof v === 'string' && v.length > MAX_FIELD ? `${v.slice(0, MAX_FIELD)}…` : v,
    ]),
  );
  return { ...rest, tool_input: shrunk };
}
