import type { ToolDetail } from './detail';
import type { Activity } from './labels';
import type { TodoItem } from './transcript';
import type { AgentUsage } from './transcript-meta';

export type AgentStatus = 'idle' | 'working' | 'asking' | 'done' | 'break' | 'error' | 'leaving';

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
  readonly model: string | null;
  readonly usage: AgentUsage | null;
  readonly todos: readonly TodoItem[];
}

export interface RoomState {
  readonly agents: Readonly<Record<string, Agent>>;
  readonly bossQueue: readonly string[];
  readonly deskCount: number;
}
