/**
 * Workflow boards on the server: every accepted hook event is folded in, and the page is told
 * whenever the boards on show change (a helper starts or ends, a board comes down).
 */
import type { RoomEvent } from '../shared/events';
import {
  emptyWorkflows,
  foldWorkflow,
  HELPER_LOST_MS,
  pruneWorkflows,
  workflowBoards,
  type WorkflowBoard,
  type WorkflowModel,
} from '../shared/workflows';
import type { EventStore } from './store/types';

/** At start, the boards are rebuilt from this much stored history. */
export const SEED_MS = 2 * HELPER_LOST_MS;
const SEED_LIMIT = 50_000;

export interface WorkflowFeed {
  add(event: RoomEvent): void;
  /** Time passes: boards come down, lost helpers count as failed. */
  tick(): void;
  boards(): WorkflowBoard[];
}

/** Recent stored events, so a restarted office still shows a run in progress. */
export function seedEvents(store: EventStore | null, now: number): readonly RoomEvent[] {
  if (!store) return [];
  try {
    return store.range(now - SEED_MS, now, SEED_LIMIT).events;
  } catch {
    // No history to read: the boards start empty.
    return [];
  }
}

export function createWorkflowFeed(opts: {
  readonly now: () => number;
  readonly seed: readonly RoomEvent[];
  readonly onChange: (boards: WorkflowBoard[]) => void;
}): WorkflowFeed {
  let model: WorkflowModel = pruneWorkflows(
    opts.seed.reduce(foldWorkflow, emptyWorkflows()),
    opts.now(),
  );
  let shown = JSON.stringify(workflowBoards(model, opts.now()));

  const check = () => {
    const boards = workflowBoards(model, opts.now());
    const key = JSON.stringify(boards);
    if (key === shown) return;
    shown = key;
    opts.onChange(boards);
  };

  return {
    add(event) {
      const next = foldWorkflow(model, event);
      if (next === model) return;
      model = next;
      check();
    },
    tick() {
      model = pruneWorkflows(model, opts.now());
      check();
    },
    boards: () => workflowBoards(model, opts.now()),
  };
}
