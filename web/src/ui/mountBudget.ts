import type { Container } from 'pixi.js';
import type { RoomConfig } from '../../../src/shared/config';
import type { MoodFilter } from '../look/mood-filter';
import { BudgetProps } from '../scene/BudgetProps';
import { BudgetGuard } from './BudgetGuard';
import type { Notice } from './notify';

export interface BudgetMountDeps {
  /** The office scene, and the layer the props go under (the people). */
  readonly scene: Container;
  readonly above: Container;
  /** The stream overlay has no room to dim or props to show. */
  readonly overlay: boolean;
  readonly mood: MoodFilter;
  readonly save: (config: RoomConfig) => Promise<RoomConfig>;
  readonly toast: (text: string) => void;
  readonly notify: (notice: Notice) => void;
  readonly privacy: () => boolean;
}

export interface MountedBudget {
  readonly guard: BudgetGuard;
  /** What the office shows now (for the e2e hook). */
  snapshot(): {
    readonly dim: boolean;
    readonly spend: string | null;
    readonly sign: string | null;
  };
}

/** The cost guard: the settings field, the notes and, past the budget, the office's signs. */
export function mountBudget(deps: BudgetMountDeps): MountedBudget {
  const props = deps.overlay ? null : new BudgetProps();
  if (props) deps.scene.addChildAt(props, deps.scene.getChildIndex(deps.above));
  let dim = false;
  const guard = new BudgetGuard({
    save: deps.save,
    toast: deps.toast,
    notify: deps.notify,
    privacy: deps.privacy,
    over: (spent) => {
      props?.set(spent);
      dim = spent !== null && !deps.overlay;
      deps.mood.setDim(dim);
    },
  });
  return {
    guard,
    snapshot: () => ({ dim, ...(props?.shown ?? { spend: null, sign: null }) }),
  };
}
