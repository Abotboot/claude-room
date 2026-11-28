import type { Activity } from './labels';
import type { Todo } from './todos';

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
  /** The agent's own task list (TodoWrite / Task tools), newest version. */
  readonly todos: readonly Todo[];
}

export interface RoomState {
  readonly agents: Readonly<Record<string, Agent>>;
  readonly bossQueue: readonly string[];
  readonly deskCount: number;
}
