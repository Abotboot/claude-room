/**
 * Words for the office level: the badge in the bottom bar, the level card and the level-up
 * note. Pure, so it is unit tested.
 */
import { joinUnlocks, unlocksAt } from '../../../src/shared/level-unlocks';
import { LEVELS, XP, type LevelView } from '../../../src/shared/levels';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Whole percent of the way to the next level. */
export const percent = (v: LevelView): number => Math.floor(v.progress * 100);

export const badgeText = (v: LevelView): string => `Lv ${v.level}`;

export function badgeLabel(v: LevelView): string {
  const head = `Office level ${v.level}, ${v.name}`;
  return v.nextName ? `${head}: ${percent(v)}% of the way to ${v.nextName}` : `${head}: top level`;
}

export function progressLine(v: LevelView): string {
  if (v.next === null || v.nextName === null) return `${v.points} points. The top level!`;
  return `${v.points - v.from} of ${v.next - v.from} points to level ${v.level + 1}, ${v.nextName}.`;
}

/** What has counted so far, one short line each. */
export function statLines(v: LevelView): string[] {
  const streak =
    v.bestStreak > v.streak
      ? `Longest streak: ${plural(v.bestStreak, 'day')} in a row (now ${v.streak})`
      : `Streak: ${plural(v.streak, 'day')} in a row`;
  return [
    `${v.hours} ${v.hours === 1 ? 'hour' : 'hours'} with agents at work`,
    `${plural(v.tasks, 'task')} done`,
    `${plural(v.sessions, 'session')}`,
    streak,
    v.prs === null
      ? 'Merged pull requests count once GitHub is on'
      : `${plural(v.prs, 'pull request')} merged`,
  ];
}

export const pointsHint = (): string =>
  `Points: ${XP.hour} an hour of work, ${XP.task} a task done, ${XP.session} a session, ` +
  `${XP.streakDay} a day of your longest streak, ${XP.pr} a merged pull request.`;

export interface LadderRow {
  readonly level: number;
  readonly title: string;
  readonly unlocks: string;
  readonly reached: boolean;
}

/** Every level with what it brings, and whether the office is there yet. */
export function ladder(level: number, worldName: (id: string) => string): LadderRow[] {
  return LEVELS.map((l) => ({
    level: l.level,
    title: `Level ${l.level} · ${l.name}`,
    unlocks:
      l.level === 1
        ? 'Three desks, boxes and the Classic office'
        : capitalise(joinUnlocks(unlocksAt(l.level, worldName))),
    reached: l.level <= level,
  }));
}

const capitalise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The level-up note: "The office grew to level 3, Small office! New: one more desk and …" */
export function levelUpNote(
  level: number,
  name: string,
  worldName: (id: string) => string,
): string {
  const added = joinUnlocks(unlocksAt(level, worldName));
  return `The office grew to level ${level}, ${name}!${added ? ` New: ${added}.` : ''}`;
}
