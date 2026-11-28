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

/** Largest PermissionRequest body the opt-in hook sends (the server accepts up to 1 MB). */
export const MAX_PERMISSION_BODY = 500_000;

/**
 * Body for the permission hook. Never cuts tool_input: the boss must see the exact command
 * Claude would run. Too big to send means null, and Claude asks in the terminal instead.
 */
export function permissionBody(payload: unknown): string | null {
  const { tool_response: _drop, ...rest } = (payload ?? {}) as Record<string, unknown>;
  const body = JSON.stringify(rest);
  return Buffer.byteLength(body) > MAX_PERMISSION_BODY ? null : body;
}
