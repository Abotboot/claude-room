import type { ToolDetail } from './detail';
import type { EffectKind } from './celebrations';
import type { Activity } from './labels';
import type { AgentUsage } from './transcript-meta';
import type { Todo } from './todos';
import type { Stuck, Watch } from './stuck';

export type AgentStatus =
  'idle' | 'working' | 'asking' | 'done' | 'break' | 'error' | 'leaving' | 'lounging';

/** The latest celebration or courier for an agent; `at` tells the client when it happened. */
export interface AgentEffect {
  readonly kind: EffectKind;
  readonly label: string | null;
  readonly at: number;
}

export interface Agent {
  readonly id: string;
  readonly sessionId: string;
  readonly parentId: string | null;
  readonly name: string;
  readonly project: string;
  readonly cwd: string;
  readonly status: AgentStatus;
  readonly activity: Activity | null;
  readonly question: string | null;
  readonly deskIndex: number;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly waitingSince: number | null;
  readonly toolCount: number;
  /** Last code or command this agent touched, for the monitor zoom. */
  readonly detail: ToolDetail | null;
  /** From the session transcript (main agents only); null until known. */
  /** What the stuck detector has noticed (hashes and times only). */
  readonly watch: Watch;
  /** Why the agent looks stuck right now, or null. */
  readonly stuck: Stuck | null;
  /** The agent's latest short text from its transcript (never stored in the event history). */
  readonly thought: string | null;
  readonly model: string | null;
  readonly usage: AgentUsage | null;
  /** The agent's own task list (TodoWrite / Task tools, hooks or transcript), newest version. */
  readonly todos: readonly Todo[];
  readonly effect: AgentEffect | null;
}

export interface RoomState {
  readonly agents: Readonly<Record<string, Agent>>;
  readonly bossQueue: readonly string[];
  readonly deskCount: number;
}
