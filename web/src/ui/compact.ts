/** What the compact always-on-top window shows: counters and the boss queue. Pure. */
import { redactSecrets } from '../../../src/shared/redact';
import type { Agent, RoomState } from '../../../src/shared/state';

export interface CompactRow {
  readonly id: string;
  readonly name: string;
  readonly question: string;
  readonly waited: string;
}

export interface CompactSummary {
  readonly working: number;
  readonly waiting: number;
  readonly queue: readonly CompactRow[];
}

const pad = (n: number) => String(n).padStart(2, '0');

export function formatWaited(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${pad(s % 60)}s`;
}

export function compactSummary(state: RoomState, privacy: boolean, now: number): CompactSummary {
  const agents = Object.values(state.agents);
  const queue = state.bossQueue
    .map((id) => state.agents[id])
    .filter((a): a is Agent => a !== undefined);
  return {
    working: agents.filter((a) => a.status === 'working').length,
    waiting: queue.length,
    queue: queue.map((a) => ({
      id: a.id,
      name: a.name,
      question: privacy ? '' : redactSecrets(a.question ?? ''),
      waited: formatWaited(now - (a.waitingSince ?? now)),
    })),
  };
}
