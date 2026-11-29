import type { Container } from 'pixi.js';
import { NewspaperProp } from '../scene/NewspaperProp';
import { NewspaperDialog } from './NewspaperDialog';

const UNREAD_CHECK_MS = 60 * 60_000;

export interface MountedNewspaper {
  readonly isOpen: boolean;
  open(weeksBack: number): void;
}

/**
 * The weekly newspaper on the boss desk (added to `scene` under `above`): the prop shows a
 * new edition until it is read; `hidden` says when names and details must stay private.
 */
export function mountNewspaper(
  scene: Container,
  above: Container,
  hidden: () => boolean,
): MountedNewspaper {
  const paper = new NewspaperDialog(() => prop.setUnread(false), hidden);
  const prop = new NewspaperProp(() => void paper.open());
  prop.setUnread(paper.unread());
  scene.addChildAt(prop, scene.getChildIndex(above));
  window.setInterval(() => prop.setUnread(paper.unread()), UNREAD_CHECK_MS);
  return {
    get isOpen() {
      return paper.isOpen;
    },
    open: (weeksBack) => void paper.open(weeksBack),
  };
}
