import type { Container } from 'pixi.js';
import type { MorningEdition } from '../../../src/shared/morning-paper';
import { MorningPaperProp } from '../scene/MorningPaperProp';
import { NewspaperProp } from '../scene/NewspaperProp';
import { NewspaperDialog } from './NewspaperDialog';

const UNREAD_CHECK_MS = 60 * 60_000;
const MORNING_READ_KEY = 'claude-room.morning-read';

export interface MountedNewspaper {
  readonly isOpen: boolean;
  open(weeksBack: number): void;
  /** Puts today's morning paper on the boss desk (until the day ends). */
  morning(edition: MorningEdition): void;
  /** Opens today's morning paper; null while there is none. */
  readonly openMorning: (() => void) | null;
  /** For the end-to-end tests: the morning paper's day, or null when none is on the desk. */
  morningDay(): string | null;
}

const readMorning = (): string | null => {
  try {
    return localStorage.getItem(MORNING_READ_KEY);
  } catch {
    return null;
  }
};
const saveMorning = (day: string): void => {
  try {
    localStorage.setItem(MORNING_READ_KEY, day);
  } catch {
    // Not remembered: the dot just stays.
  }
};

const todayKey = (): string => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * The newspapers on the boss desk (added to `scene` under `above`): the weekly paper shows a new
 * edition until it is read, and the morning paper lies there on days work started after a quiet
 * night. `hidden` says when names and details must stay private.
 */
export function mountNewspaper(
  scene: Container,
  above: Container,
  hidden: () => boolean,
): MountedNewspaper {
  const paper = new NewspaperDialog(() => prop.setUnread(false), hidden);
  const prop = new NewspaperProp(() => void paper.open());
  let edition: MorningEdition | null = null;
  const today = () => (edition && edition.day === todayKey() ? edition : null);
  const refreshMorning = () => {
    const e = today();
    morningProp.show(e !== null, e !== null && readMorning() !== e.day);
  };
  const openMorning = () => {
    const e = today();
    if (e) void paper.openMorning(e, () => (saveMorning(e.day), refreshMorning()));
  };
  const morningProp = new MorningPaperProp(openMorning);
  prop.setUnread(paper.unread());
  scene.addChildAt(prop, scene.getChildIndex(above));
  scene.addChildAt(morningProp, scene.getChildIndex(above));
  window.setInterval(() => {
    prop.setUnread(paper.unread());
    refreshMorning();
  }, UNREAD_CHECK_MS);
  return {
    get isOpen() {
      return paper.isOpen;
    },
    open: (weeksBack) => void paper.open(weeksBack),
    morning(e) {
      edition = e;
      refreshMorning();
    },
    get openMorning() {
      return today() ? openMorning : null;
    },
    morningDay: () => today()?.day ?? null,
  };
}
