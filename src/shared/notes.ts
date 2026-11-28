import type { RoomEvent } from './events';
import { agentKey } from './reducer';
import type { Agent, RoomState } from './state';

/** A note (paper plane) passed from one agent to another; toId null means "out the door". */
export interface Note {
  readonly fromId: string;
  readonly toId: string | null;
  readonly recipient: string;
  readonly at: number;
}

const BROADCAST = '*';

/** Same session first (own subagents), then the rest of the office. */
const rank = (sessionId: string, a: Agent): number => (a.sessionId === sessionId ? 0 : 1);

function findRecipient(state: RoomState, e: RoomEvent, fromId: string): string | null {
  const wanted = e.recipient?.toLowerCase();
  if (!wanted || wanted === BROADCAST) return null;
  const match = Object.values(state.agents)
    .filter((a) => a.id !== fromId && a.status !== 'leaving' && a.name.toLowerCase() === wanted)
    .sort((a, b) => rank(e.sessionId, a) - rank(e.sessionId, b) || a.createdAt - b.createdAt);
  return match[0]?.id ?? null;
}

/** Turns a note-sending tool call into a Note; call it with the state after the event. */
export function noteFor(e: RoomEvent, state: RoomState): Note | null {
  if (e.kind !== 'tool_start' || !e.recipient) return null;
  const fromId = agentKey(e);
  return { fromId, toId: findRecipient(state, e, fromId), recipient: e.recipient, at: e.at };
}
