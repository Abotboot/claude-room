import type { Container } from 'pixi.js';
import type { Look } from '../../../src/shared/config';
import { EmployeePortrait } from '../scene/EmployeePortrait';
import type { Theme } from '../scene/office-look';
import type { SpriteSet } from '../scene/sprites';

const FIRST_PICK_MS = 5_000;
const PICK_EVERY_MS = 6 * 60 * 60_000;

export interface MountedPortrait {
  /** Redraws the framed project (its look can change in the character editor). */
  show(): void;
  setTheme(theme: Theme): void;
  setFramed(framed: boolean): void;
}

/**
 * Employee of the month: the busiest project of the last 30 days, framed on the wall (added
 * to `scene` under `above`). Asked of the server a few seconds after start, then every 6 hours.
 */
export function mountPortrait(
  scene: Container,
  above: Container,
  sprites: SpriteSet,
  lookOf: (project: string) => Look,
  /** False in the demo: there is no server to ask (and its history isn't the demo's). */
  ask = true,
): MountedPortrait {
  const portrait = new EmployeePortrait(sprites);
  let employee: string | null = null;
  const show = () => portrait.setLook(employee ? lookOf(employee) : null);
  scene.addChildAt(portrait, scene.getChildIndex(above));
  const pick = async () => {
    if (document.hidden) return;
    try {
      const res = await fetch('/api/employee');
      const body: unknown = res.ok ? await res.json() : null;
      const project = (body as { project?: unknown } | null)?.project;
      employee = typeof project === 'string' ? project : null;
    } catch {
      employee = null; // history is off: the frame stays empty
    }
    show();
  };
  if (ask) {
    window.setTimeout(() => void pick(), FIRST_PICK_MS);
    window.setInterval(() => void pick(), PICK_EVERY_MS);
  }
  return {
    show,
    setTheme: (theme) => portrait.setTheme(theme),
    setFramed: (framed) => portrait.setFramed(framed),
  };
}
