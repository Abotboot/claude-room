/**
 * Where the workflow board stands (a flip chart right of the boss desk, under the globe) and how
 * its progress bar splits. Pure.
 */
import type { WorkflowBoard } from '../../../src/shared/workflows';
import type { Rect } from './layout';

const r = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

/** The flip chart's drawing origin and size (room pixels). */
export const EASEL = r(684, 204, 54, 84);
/** Click area, a little bigger than the art. */
export const EASEL_HOTSPOT = r(678, 198, 66, 96);
/** Floor under its legs: people walk around it. */
export const EASEL_FOOTPRINT = r(684, 256, 54, 34);

export interface BarPart {
  readonly kind: 'done' | 'failed' | 'running';
  readonly x: number;
  readonly w: number;
}

type Counts = Pick<WorkflowBoard, 'done' | 'failed' | 'running' | 'total'>;

/** The bar's coloured parts over `width` pixels: done, then failed, then running. */
export function barParts(b: Counts, width: number): BarPart[] {
  const total = Math.max(b.total, b.done + b.failed + b.running);
  if (total <= 0 || width <= 0) return [];
  const order = [
    ['done', b.done],
    ['failed', b.failed],
    ['running', b.running],
  ] as const;
  const parts: BarPart[] = [];
  let count = 0;
  let x = 0;
  for (const [kind, n] of order) {
    count += n;
    const end = Math.round((count / total) * width);
    if (n > 0 && end > x) parts.push({ kind, x, w: end - x });
    x = end;
  }
  return parts;
}

/** "5/8": helpers finished (done or failed) of all. */
export const easelCount = (b: Pick<WorkflowBoard, 'done' | 'failed' | 'total'>): string =>
  `${b.done + b.failed}/${b.total}`;
