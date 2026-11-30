/**
 * Which shirt colour each project wears. The painted Classic office keeps its old rule: the
 * colour a project's name hashes to. A drawn world spreads the projects in the office over its
 * colours: projects are taken in name order, each first trying its hashed colour and otherwise
 * the next free one, so the result never depends on which view or event asked first. Only once
 * every colour is taken do two projects share one. Projects not in the office (an old log line)
 * wear their hashed colour. Pure apart from the remembered choices.
 */
import { hash, pickBy, SHIRTS } from './palette';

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

/** Sorted, without repeats: the same projects always give the same list. */
const normalise = (projects: Iterable<string>): readonly string[] => [...new Set(projects)].sort();

/** Every project's colour index, worked out in name order (so call order never matters). */
export function assignShirts(count: number, projects: Iterable<string>): Taken {
  return normalise(projects).reduce<Taken>(
    (taken, p) => pickShirt(count, taken, p).taken,
    new Map(),
  );
}

/** One list of shirt colours and the projects wearing them, shared by the room and the log. */
export class ShirtPicker {
  private shirts: readonly number[] = SHIRTS;
  private spread = false;
  private projects: readonly string[] = [];
  private taken: Taken = new Map();

  /**
   * A new list (a world switch). `spread`: give the office's projects different colours while
   * there are enough (drawn worlds); otherwise every project wears its hashed colour (Classic).
   */
  setShirts(shirts: readonly number[], spread = false): void {
    this.shirts = shirts.length > 0 ? shirts : SHIRTS;
    this.spread = spread;
    this.taken = assignShirts(this.shirts.length, this.projects);
  }

  /** The projects in the office now. True when that changed anyone's colour. */
  setProjects(projects: Iterable<string>): boolean {
    const next = normalise(projects);
    if (next.length === this.projects.length && next.every((p, i) => p === this.projects[i]))
      return false;
    this.projects = next;
    this.taken = assignShirts(this.shirts.length, next);
    return this.spread;
  }

  shirtFor(project: string): number {
    if (!this.spread) return pickBy(this.shirts, project);
    const index = this.taken.get(project) ?? hash(project) % this.shirts.length;
    return this.shirts[index] ?? (SHIRTS[0] as number);
  }
}
