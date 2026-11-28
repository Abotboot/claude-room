import { z } from 'zod';
import { effectFor, type RoomEffect, type ToolPhase } from './celebrations';
import { baseName, describeTool, truncate, type Activity } from './labels';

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
  /** Celebration or courier to show for this event (see celebrations.ts). */
  readonly effect: RoomEffect | null;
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

function messageOf(kind: RoomEventKind, p: HookPayload, activity: Activity | null): string | null {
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

export function toRoomEvent(raw: unknown, now: number): RoomEvent | null {
  const parsed = HookPayloadSchema.safeParse(raw);
  if (!parsed.success) return null;
  const p = parsed.data;
  const kind = kindOf(p);
  const activity = p.tool_name ? describeTool(p.tool_name, p.tool_input) : null;
  const cwd = p.cwd ?? '';
  return {
    kind,
    hook: p.hook_event_name ?? 'unknown',
    sessionId: p.session_id,
    agentId: p.agent_id ?? null,
    agentType: p.agent_type ?? null,
    cwd,
    project: cwd ? baseName(cwd) : 'unknown',
    activity,
    message: messageOf(kind, p, activity),
    effect: effectOf(kind, p),
    at: now,
  };
}
