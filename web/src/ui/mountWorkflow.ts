import type { Container } from 'pixi.js';
import type { WorkflowBoard } from '../../../src/shared/workflows';
import { WorkflowEasel } from '../scene/WorkflowEasel';

export interface MountedWorkflow {
  /** The boards on show now (from the office's feed). */
  boards(): readonly WorkflowBoard[];
  set(boards: readonly WorkflowBoard[]): void;
  /** For the end-to-end tests: the count on the flip chart, or null when it is away. */
  snapshot(): string | null;
}

/**
 * The workflow board: a flip chart in the room while a helper run is on show, standing under
 * the people. `changed` tells the page whether one is up (for its click area and card).
 */
export function mountWorkflow(
  scene: Container,
  under: Container,
  changed: (up: boolean) => void,
): MountedWorkflow {
  const easel = new WorkflowEasel();
  scene.addChildAt(easel, scene.getChildIndex(under));
  let current: readonly WorkflowBoard[] = [];
  return {
    boards: () => current,
    set(boards) {
      current = boards;
      easel.show(boards[0] ?? null);
      changed(boards.length > 0);
    },
    snapshot: () => easel.snapshot,
  };
}
