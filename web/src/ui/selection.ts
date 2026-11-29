import type { Agent, RoomState } from '../../../src/shared/state';
import { boardAgent } from '../../../src/shared/todos';

/** Whose tasks to show: the selected agent if it is still here, else the latest one with todos. */
export function taskAgent(state: RoomState, selectedId: string | null): Agent | null {
  const picked = selectedId ? state.agents[selectedId] : undefined;
  if (picked && picked.status !== 'leaving') return picked;
  return boardAgent(state);
}

/** Whose list goes on the whiteboard: the selected agent if it has todos, else the latest list. */
export function wallAgent(state: RoomState, selectedId: string | null): Agent | null {
  const picked = taskAgent(state, selectedId);
  return picked && picked.todos.length > 0 ? picked : boardAgent(state);
}

/**
 * The desk an agent sits at in this room's state, or null when it has none (lounge agents have
 * -1 when every desk is taken). Read at click time: switching rooms renumbers desks.
 */
export function deskOf(state: RoomState | null, id: string, deskCount: number): number | null {
  const desk = state?.agents[id]?.deskIndex;
  return desk !== undefined && desk >= 0 && desk < deskCount ? desk : null;
}

type Listener = (id: string | null) => void;

/** Tiny UI state: which character the user clicked. */
export class Selection {
  private current: string | null = null;
  private readonly listeners: Listener[] = [];

  get id(): string | null {
    return this.current;
  }

  /** Clicking the selected character again clears the selection. */
  toggle(id: string): void {
    this.set(this.current === id ? null : id);
  }

  set(id: string | null): void {
    if (id === this.current) return;
    this.current = id;
    for (const l of this.listeners) l(id);
  }

  subscribe(listener: Listener): void {
    this.listeners.push(listener);
  }
}
