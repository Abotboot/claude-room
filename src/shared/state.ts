import type { ToolDetail } from './detail';
import type { Activity } from './labels';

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
}

export interface RoomState {
  readonly agents: Readonly<Record<string, Agent>>;
  readonly bossQueue: readonly string[];
  readonly deskCount: number;
}
