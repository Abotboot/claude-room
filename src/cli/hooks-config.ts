/** Pure functions that merge our hook into a Claude Code settings object without touching others. */

export const HOOK_EVENTS = [
  'SessionStart',
  'SessionEnd',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'PermissionRequest',
  'Notification',
  'SubagentStart',
  'SubagentStop',
  'Stop',
  'PreCompact',
  'TeammateIdle',
] as const;

const TOOL_EVENTS = new Set<string>([
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'PermissionRequest',
]);

type Json = Record<string, unknown>;
interface HookCommand {
  type: string;
  command?: string;
  [k: string]: unknown;
}
interface HookEntry {
  matcher?: string;
  hooks?: HookCommand[];
  [k: string]: unknown;
}

export const buildCommand = (emitPath: string): string => `node "${emitPath.replace(/\\/g, '/')}"`;

/** Ours: the default ~/.claude-room emitter, or exactly `command` (custom CLAUDE_ROOM_HOME). */
const isOurs =
  (command?: string) =>
  (entry: HookEntry): boolean =>
    Array.isArray(entry.hooks) &&
    entry.hooks.some(
      (h) =>
        typeof h.command === 'string' &&
        (/\.claude-room\/emit\.mjs/.test(h.command) || h.command === command),
    );

/**
 * The opt-in approve-from-screen hook (PermissionRequest only): the default
 * ~/.claude-room/permission.mjs, or exactly `command` (custom CLAUDE_ROOM_HOME).
 */
const isApprove =
  (command?: string) =>
  (entry: HookEntry): boolean =>
    Array.isArray(entry.hooks) &&
    entry.hooks.some(
      (h) =>
        typeof h.command === 'string' &&
        (/\.claude-room\/permission\.mjs/.test(h.command) || h.command === command),
    );

const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

function hooksOf(settings: unknown): Record<string, HookEntry[]> {
  if (!isObject(settings)) throw new Error('settings.json must contain a JSON object');
  const hooks = settings.hooks ?? {};
  if (!isObject(hooks)) throw new Error('"hooks" in settings.json must be an object');
  return hooks as Record<string, HookEntry[]>;
}

const ourEntry = (event: string, command: string): HookEntry => ({
  ...(TOOL_EVENTS.has(event) ? { matcher: '*' } : {}),
  hooks: [{ type: 'command', command, timeout: 5 }],
});

/** The full event → entries map we want, e.g. for a plugin's hooks/hooks.json. */
export const buildHooksMap = (command: string): Record<string, HookEntry[]> =>
  Object.fromEntries(HOOK_EVENTS.map((event) => [event, [ourEntry(event, command)]]));

export function addHooks(settings: unknown, command: string): { settings: Json; added: string[] } {
  const current = hooksOf(settings);
  const added: string[] = [];
  const next: Record<string, HookEntry[]> = { ...current };
  for (const event of HOOK_EVENTS) {
    const entries = Array.isArray(current[event]) ? current[event] : [];
    const mine = entries.find(isOurs(command));
    const wanted = ourEntry(event, command);
    if (mine && JSON.stringify(mine) === JSON.stringify(wanted)) continue;
    if (!mine) added.push(event);
    next[event] = [...entries.filter((e) => !isOurs(command)(e)), wanted];
  }
  return { settings: { ...(settings as Json), hooks: next }, added };
}

/** Removes our event hooks and the approve hook (uninstall takes everything of ours). */
export function removeHooks(
  settings: unknown,
  command?: string,
  approveCommand?: string,
): { settings: Json; removed: number } {
  const current = hooksOf(settings);
  let removed = 0;
  const next: Record<string, HookEntry[]> = {};
  for (const [event, entries] of Object.entries(current)) {
    if (!Array.isArray(entries)) {
      next[event] = entries;
      continue;
    }
    const kept = entries.filter((e) => !isOurs(command)(e) && !isApprove(approveCommand)(e));
    removed += entries.length - kept.length;
    if (kept.length > 0) next[event] = kept;
  }
  const { hooks: _drop, ...rest } = settings as Json;
  return { settings: Object.keys(next).length ? { ...rest, hooks: next } : rest, removed };
}

/** Seconds Claude Code lets the approve hook run: a bit more than its 55s wait. */
export const APPROVE_TIMEOUT_S = 60;
const APPROVE_EVENT = 'PermissionRequest';

export function addApproveHook(
  settings: unknown,
  command: string,
): { settings: Json; added: boolean } {
  const current = hooksOf(settings);
  const entries = Array.isArray(current[APPROVE_EVENT]) ? current[APPROVE_EVENT] : [];
  const mine = entries.find(isApprove(command));
  const wanted: HookEntry = {
    matcher: '*',
    hooks: [{ type: 'command', command, timeout: APPROVE_TIMEOUT_S }],
  };
  if (mine && JSON.stringify(mine) === JSON.stringify(wanted)) {
    return { settings: settings as Json, added: false };
  }
  const hooks = {
    ...current,
    [APPROVE_EVENT]: [...entries.filter((e) => !isApprove(command)(e)), wanted],
  };
  return { settings: { ...(settings as Json), hooks }, added: !mine };
}

export function removeApproveHook(
  settings: unknown,
  command?: string,
): { settings: Json; removed: number } {
  const current = hooksOf(settings);
  const entries = Array.isArray(current[APPROVE_EVENT]) ? current[APPROVE_EVENT] : [];
  const kept = entries.filter((e) => !isApprove(command)(e));
  if (kept.length === entries.length) return { settings: settings as Json, removed: 0 };
  const { [APPROVE_EVENT]: _drop, ...others } = current;
  const hooks = kept.length ? { ...others, [APPROVE_EVENT]: kept } : others;
  return { settings: { ...(settings as Json), hooks }, removed: entries.length - kept.length };
}

export function hasApproveHook(settings: unknown, command?: string): boolean {
  try {
    const entries = hooksOf(settings)[APPROVE_EVENT];
    return Array.isArray(entries) && entries.some(isApprove(command));
  } catch {
    return false;
  }
}

export function hasHooks(settings: unknown, command?: string): boolean {
  try {
    return Object.values(hooksOf(settings)).some(
      (e) => Array.isArray(e) && e.some(isOurs(command)),
    );
  } catch {
    return false;
  }
}
