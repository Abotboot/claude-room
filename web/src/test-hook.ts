import type { Application } from 'pixi.js';
import type { MoodFilter } from './look/mood-filter';
import type { CameraRig } from './scene/CameraRig';
import type { Director } from './scene/Director';
import type { FramePacer } from './scene/FramePacer';
import type { Rain } from './scene/Rain';
import { countNodes } from './scene/scene-size';
import type { Visitors } from './scene/Visitors';
import type { Whiteboard } from './scene/Whiteboard';
import type { MountedBudget } from './ui/mountBudget';
import type { MountedGithub } from './ui/mountGithub';
import type { MountedItems } from './ui/mountItems';
import type { MountedWorkflow } from './ui/mountWorkflow';
import type { Selection } from './ui/selection';

export interface TestHookParts {
  readonly app: Application;
  readonly director: Director;
  readonly camera: CameraRig;
  readonly pacer: FramePacer;
  readonly visitors: Visitors;
  readonly whiteboard: Whiteboard;
  readonly rain: Rain;
  readonly mood: MoodFilter;
  readonly selection: Selection;
  readonly github: MountedGithub | null;
  readonly layers: () => readonly string[];
  readonly items: () => MountedItems | null;
  readonly workflow: MountedWorkflow | null;
  readonly budget: MountedBudget;
  /** How often each surprise happened, and the morning paper's day on the desk. */
  readonly surprises: () => Readonly<Record<string, number | string | null>>;
}

/**
 * Read-only hook for the end-to-end tests (`?test` only): positions, frame timing and what is
 * on screen, as window.__claudeRoom. Nothing in it can change the office.
 */
export function exposeTestHook(p: TestHookParts): void {
  let frames = 0;
  p.app.ticker.add(() => void frames++);
  const hook = {
    chars: () => p.director.snapshot(),
    frames: () => frames,
    planes: () => p.director.planesInFlight,
    talk: () => p.director.talk.current,
    camera: () => p.camera.current,
    layers: () => [...p.layers()],
    visitors: () => p.visitors.present(),
    item: () => p.items()?.items.openId ?? null,
    spots: () => (p.items()?.items.list ?? []).map((s) => s.id),
    selected: () => p.selection.id,
    wall: () => p.whiteboard.owner,
    mood: () => ({ mood: p.mood.mood, matrix: p.mood.matrix }),
    github: () => p.github?.snapshot() ?? null,
    workflow: () => p.workflow?.snapshot() ?? null,
    budget: () => p.budget.snapshot(),
    surprises: () => p.surprises(),
    // How many things are on the stage: the soak script watches it for leaks.
    sceneSize: () => countNodes(p.app.stage),
    pace: () => p.pacer.fps,
    // What keeps the full frame rate on (for tests and for chasing a busy calm room).
    motion: () => ({
      camera: p.camera.moving,
      people: p.director.moving,
      visitors: p.visitors.moving,
      rain: p.rain.visible,
      board: p.whiteboard.moving,
    }),
  };
  Object.assign(window, { __claudeRoom: hook });
}
