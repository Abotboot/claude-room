import type { EffectKind } from './celebrations';
import type { RoomEvent, RoomEventKind } from './events';
import type { ActivityKind } from './labels';
import type { RoomState } from './state';

export interface LogEntry {
  readonly at: number;
  readonly agentId: string;
  readonly agentName: string;
  readonly project: string;
  readonly kind: RoomEventKind;
  readonly text: string;
  /** Lets the client show the entry without details (privacy mode). */
  readonly activityKind: ActivityKind | null;
}

/** Log lines for successes; tool ends are otherwise silent. Failures keep their detail. */
const EFFECT_TEXT: Partial<Record<EffectKind, string>> = {
  tests_pass: 'Tests passed',
  commit: 'Committed',
  push: 'Pushed',
  build_ok: 'Build passed',
  party: 'Merged! Office party',
};

const TEXT: Partial<Record<RoomEventKind, (e: RoomEvent) => string>> = {
  session_start: () => 'Arrived at the office',
  session_end: () => 'Went home',
  prompt: () => 'Got a new task from the boss',
  tool_start: (e) => e.activity?.label ?? 'Working',
  tool_fail: (e) => `Failed: ${e.activity?.label ?? 'a step'}`,
  needs_boss: (e) => e.message ?? 'Needs the boss',
  idle_prompt: () => 'Waiting for the next task',
  subagent_start: (e) => `Helper ${e.agentType ?? ''} joined`.replace(/\s+/g, ' ').trim(),
  subagent_stop: () => 'Helper finished and left',
  stop: () => 'Finished the task',
  compact: () => 'Compacting memory',
  teammate_idle: () => 'Idle, resting on the sofa',
};

/** Returns null for events too noisy to log (e.g. every tool end). */
export function toLogEntry(e: RoomEvent, state: RoomState): LogEntry | null {
  const text = (e.effect && EFFECT_TEXT[e.effect.kind]) || TEXT[e.kind]?.(e);
  if (!text) return null;
  const agentId = e.agentId ? `${e.sessionId}:${e.agentId}` : e.sessionId;
  return {
    at: e.at,
    agentId,
    agentName: state.agents[agentId]?.name ?? e.project,
    project: e.project,
    kind: e.kind,
    text,
    activityKind: e.activity?.kind ?? null,
  };
}
