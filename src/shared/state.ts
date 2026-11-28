import type { EffectKind } from './celebrations';
import type { Activity } from './labels';
import type { TodoItem } from './transcript';
import type { AgentUsage } from './transcript-meta';

export type AgentStatus = 'idle' | 'working' | 'asking' | 'done' | 'break' | 'error' | 'leaving';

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
  /** From the session transcript (main agents only); null until known. */
  readonly model: string | null;
  readonly usage: AgentUsage | null;
  readonly todos: readonly TodoItem[];
  readonly effect: AgentEffect | null;
}

export interface RoomState {
  readonly agents: Readonly<Record<string, Agent>>;
  readonly bossQueue: readonly string[];
  readonly deskCount: number;
}
