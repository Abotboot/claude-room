import { z } from 'zod';
import { extractDetail, type ToolDetail } from './detail';
import { effectFor, type RoomEffect, type ToolPhase } from './celebrations';
import { describeTool, noteRecipient, truncate, type Activity } from './labels';
import { safeModelId } from './models';
import { projectOf } from './project';
import { todoChangeFor, type TodoChange } from './todos';

/** Loose schema: Claude Code adds fields over time, so we only require what we use. */
export const HookPayloadSchema = z
  .object({
    session_id: z.string().min(1).max(200),
    hook_event_name: z.string().max(100).optional(),
    cwd: z.string().max(4096).optional(),
    transcript_path: z.string().max(4096).optional(),
    tool_name: z.string().max(300).optional(),
    tool_input: z.unknown().optional(),
    agent_id: z.string().max(200).optional(),
    agent_type: z.string().max(200).optional(),
    message: z.string().max(10_000).optional(),
    notification_type: z.string().max(100).optional(),
    permission_mode: z.string().max(50).optional(),
    teammate_name: z.string().max(200).optional(),
  })
  .passthrough();

export type HookPayload = z.infer<typeof HookPayloadSchema>;

export type RoomEventKind =
  | 'session_start'
  | 'session_end'
  | 'prompt'
  | 'tool_start'
  | 'tool_end'
  | 'tool_fail'
  | 'needs_boss'
  | 'idle_prompt'
  | 'subagent_start'
  | 'subagent_stop'
  | 'stop'
  | 'compact'
  | 'teammate_idle'
  | 'unknown';

export interface RoomEvent {
  readonly kind: RoomEventKind;
  readonly hook: string;
  readonly sessionId: string;
  readonly agentId: string | null;
  readonly agentType: string | null;
  readonly cwd: string;
  readonly project: string;
  readonly activity: Activity | null;
  readonly message: string | null;
  /** Set when a tool call changes the agent's todo list. */
  readonly todos: TodoChange | null;
  /** Capped, redacted code/command for the monitor zoom (tool starts and permission asks). */
  readonly detail: ToolDetail | null;
  /** Celebration or courier to show for this event (see celebrations.ts). */
  readonly effect: RoomEffect | null;
  /** Who a note (SendMessage, Task/Agent delegation) is addressed to; '*' for everyone. */
  readonly recipient: string | null;
  /** Model id from SessionStart (null otherwise): the hat before the transcript is read. */
  readonly model: string | null;
  readonly at: number;
}

const SIMPLE_KINDS: Record<string, RoomEventKind> = {
  SessionStart: 'session_start',
  SessionEnd: 'session_end',
  UserPromptSubmit: 'prompt',
  PreToolUse: 'tool_start',
  PostToolUse: 'tool_end',
  PostToolUseFailure: 'tool_fail',
  PermissionRequest: 'needs_boss',
  SubagentStart: 'subagent_start',
  SubagentStop: 'subagent_stop',
  Stop: 'stop',
  PreCompact: 'compact',
  TeammateIdle: 'teammate_idle',
};

function notificationKind(p: HookPayload): RoomEventKind {
  switch (p.notification_type) {
    case 'permission_prompt':
    case 'elicitation_dialog':
      return 'needs_boss';
    case 'idle_prompt':
      return 'idle_prompt';
  }
  const msg = p.message ?? '';
  if (/permission/i.test(msg)) return 'needs_boss';
  if (/waiting for your input/i.test(msg)) return 'idle_prompt';
  return 'unknown';
}

function kindOf(p: HookPayload): RoomEventKind {
  const hook = p.hook_event_name ?? '';
  if (hook === 'Notification') return notificationKind(p);
  return SIMPLE_KINDS[hook] ?? 'unknown';
}

const clean = (line: string): string =>
  line
    .replace(/^[\s#>*_`-]+/, '')
    .replace(/[*_`]+$/, '')
    .trim();

/**
 * First line of a helper's final answer (newer Claude Code sends it on SubagentStop). A
 * heading like "## Summary" says little, so the first line that is not one wins.
 */
export function resultLine(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const lines = raw
    .slice(0, 2_000)
    .split(/\r?\n/)
    .filter((l) => clean(l) !== '');
  const line = lines.find((l) => !/^\s*#/.test(l)) ?? lines[0];
  return line ? truncate(clean(line), 120) : null;
}

function messageOf(kind: RoomEventKind, p: HookPayload, activity: Activity | null): string | null {
  if (kind === 'subagent_stop') return resultLine(p.last_assistant_message);
  if (kind === 'teammate_idle')
    return p.teammate_name ? `${truncate(p.teammate_name)} is idle` : 'Teammate is idle';
  if (kind !== 'needs_boss') return p.message ? truncate(p.message, 120) : null;
  if (p.message) return truncate(p.message, 120);
  if (!activity) return 'I have a question';
  const verb = activity.kind === 'terminal' ? 'run' : 'do';
  return `Can I ${verb}: ${activity.label}?`;
}

const PHASE: Partial<Record<RoomEventKind, ToolPhase>> = {
  tool_start: 'start',
  tool_end: 'end',
  tool_fail: 'fail',
};

function effectOf(kind: RoomEventKind, p: HookPayload): RoomEffect | null {
  const phase = PHASE[kind];
  return phase && p.tool_name ? effectFor(phase, p.tool_name, p.tool_input) : null;
}

/** Which transcript a hook payload points at. The path is untrusted: the reader must guard it. */
export function transcriptRef(raw: unknown): { sessionId: string; path: string } | null {
  const parsed = HookPayloadSchema.safeParse(raw);
  if (!parsed.success || !parsed.data.transcript_path) return null;
  return { sessionId: parsed.data.session_id, path: parsed.data.transcript_path };
}

const PLANNING: Activity = { kind: 'planning', label: 'Planning…' };

function activityOf(kind: RoomEventKind, p: HookPayload): Activity | null {
  if (p.tool_name) return describeTool(p.tool_name, p.tool_input);
  return kind === 'prompt' && p.permission_mode === 'plan' ? PLANNING : null;
}

export function toRoomEvent(raw: unknown, now: number): RoomEvent | null {
  const parsed = HookPayloadSchema.safeParse(raw);
  if (!parsed.success) return null;
  const p = parsed.data;
  const kind = kindOf(p);
  const activity = activityOf(kind, p);
  const cwd = p.cwd ?? '';
  const wantsDetail = kind === 'tool_start' || kind === 'needs_boss';
  const detail = wantsDetail && p.tool_name ? extractDetail(p.tool_name, p.tool_input) : null;
  return {
    kind,
    hook: p.hook_event_name ?? 'unknown',
    sessionId: p.session_id,
    agentId: p.agent_id ?? null,
    agentType: p.agent_type ?? null,
    cwd,
    project: projectOf(cwd),
    activity,
    message: messageOf(kind, p, activity),
    todos: kind === 'tool_start' && p.tool_name ? todoChangeFor(p.tool_name, p.tool_input) : null,
    detail,
    effect: effectOf(kind, p),
    recipient:
      kind === 'tool_start' && p.tool_name ? noteRecipient(p.tool_name, p.tool_input) : null,
    model: kind === 'session_start' ? safeModelId(p.model) : null,
    at: now,
  };
}
