/**
 * Which shirt colour each project wears. A project first tries the colour its name hashes to
 * (so a project keeps the colour it has always had when nobody else wants it); when another
 * project already wears that colour, it takes the next free one in the list. Only once every
 * colour is taken do two projects share one. Pure apart from the remembered choices.
 */
import { hash, SHIRTS } from './palette';

/** project → index into the shirt list. */
export type Taken = ReadonlyMap<string, number>;

/** The index this project wears, and the remembered choices including it. */
export function pickShirt(
  count: number,
  taken: Taken,
  project: string,
): { readonly index: number; readonly taken: Taken } {
  const known = taken.get(project);
  if (known !== undefined) return { index: known, taken };
  const n = Math.max(1, count);
  const wanted = hash(project) % n;
  const used = new Set(taken.values());
  let index = wanted;
  for (let step = 0; step < n; step++) {
    const i = (wanted + step) % n;
    if (!used.has(i)) {
      index = i;
      break;
    }
  }
  return { index, taken: new Map([...taken, [project, index]]) };
}

/** One list of shirt colours and the projects wearing them, shared by the room and the log. */
export class ShirtPicker {
  private shirts: readonly number[] = SHIRTS;
  private taken: Taken = new Map();

  /** A new list (a world switch): every project picks again, in the order they are asked for. */
  setShirts(shirts: readonly number[]): void {
    this.shirts = shirts.length > 0 ? shirts : SHIRTS;
    this.taken = new Map();
  }

  shirtFor(project: string): number {
    const picked = pickShirt(this.shirts.length, this.taken, project);
    this.taken = picked.taken;
    return this.shirts[picked.index] ?? (SHIRTS[0] as number);
  }
}
