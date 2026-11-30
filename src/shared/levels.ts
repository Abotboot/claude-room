/**
 * The office grows with your work: a level from real milestones (hours with active agents,
 * tasks done, sessions, the longest streak of active days and, with GitHub on, pull requests
 * merged). The server counts them from the event store; nothing here can be set by the page.
 * Every count only grows, so the office never shrinks. Pure.
 */
import { z } from 'zod';
import { MERGE_PR } from './celebrations';
import type { RoomEvent } from './events';
import { applyTodoChange, newlyDone, type Todo } from './todos';

/** Activity is counted in quarter hours: one event in a slot makes it an active slot. */
export const LEVEL_SLOT_MS = 15 * 60_000;
/** Sessions seen today are remembered so each counts once a day (at most this many). */
const DAY_SESSIONS_MAX = 500;

/** Points for each milestone. */
export const XP = { hour: 10, task: 5, session: 4, streakDay: 25, pr: 20 } as const;

export interface LevelInfo {
  readonly level: number;
  readonly name: string;
  /** Points needed to reach it. */
  readonly xp: number;
}

export const LEVELS: readonly LevelInfo[] = [
  { level: 1, name: 'Garage', xp: 0 },
  { level: 2, name: 'Spare room', xp: 250 },
  { level: 3, name: 'Small office', xp: 800 },
  { level: 4, name: 'Office', xp: 2_000 },
  { level: 5, name: 'Big office', xp: 4_500 },
  { level: 6, name: 'Studio', xp: 9_000 },
];
export const MAX_LEVEL = LEVELS.length;

export interface LevelUp {
  readonly level: number;
  readonly at: number;
}

/** What the server keeps (in levels.json): counts only, never text from agent work. */
export interface LevelTally {
  /** Time of the last event counted. */
  readonly until: number;
  readonly slots: number;
  readonly lastSlot: number;
  readonly tasksDone: number;
  readonly sessions: number;
  /** Local day number of the last event (-1 before any). */
  readonly day: number;
  readonly daySessions: readonly string[];
  readonly activeDays: number;
  readonly streak: number;
  readonly bestStreak: number;
  readonly prsMerged: number;
  /** The highest level reached so far, and when each level was reached. */
  readonly level: number;
  readonly levelUps: readonly LevelUp[];
}

export const emptyTally = (): LevelTally => ({
  until: 0,
  slots: 0,
  lastSlot: -1,
  tasksDone: 0,
  sessions: 0,
  day: -1,
  daySessions: [],
  activeDays: 0,
  streak: 0,
  bestStreak: 0,
  prsMerged: 0,
  level: 1,
  levelUps: [],
});

/** The tally plus each agent's todo list (kept in memory only, to see tasks move to done). */
export interface LevelAcc {
  readonly tally: LevelTally;
  readonly lists: ReadonlyMap<string, readonly Todo[]>;
}

export const emptyAcc = (tally: LevelTally = emptyTally()): LevelAcc => ({
  tally,
  lists: new Map(),
});

/** Days since 1970 in local time (so a streak follows the user's own calendar). */
export function localDayNumber(ms: number): number {
  const d = new Date(ms);
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
}

type Counts = Pick<LevelTally, 'slots' | 'tasksDone' | 'sessions' | 'bestStreak' | 'prsMerged'>;

export const pointsOf = (t: Counts): number =>
  Math.round((t.slots / 4) * XP.hour) +
  t.tasksDone * XP.task +
  t.sessions * XP.session +
  t.bestStreak * XP.streakDay +
  t.prsMerged * XP.pr;

/** The level these points earn. */
export function levelForPoints(points: number): LevelInfo {
  let out = LEVELS[0] as LevelInfo;
  for (const l of LEVELS) if (points >= l.xp) out = l;
  return out;
}

export const levelInfo = (level: number): LevelInfo =>
  LEVELS[Math.min(Math.max(level, 1), MAX_LEVEL) - 1] as LevelInfo;

const agentKey = (e: RoomEvent): string =>
  e.agentId ? `${e.sessionId}:${e.agentId}` : e.sessionId;

/** Todo lists kept at most: the oldest go first (a terminal closed without a goodbye). */
export const LISTS_MAX = 200;

/**
 * Drops the lists that end with this event: a helper's own on subagent_stop, and the session's
 * and all its helpers' on session_end (which comes without a helper id). Mutates the local copy.
 */
function forgetEnded(lists: Map<string, readonly Todo[]>, e: RoomEvent): void {
  if (e.kind === 'subagent_stop' && e.agentId) lists.delete(agentKey(e));
  if (e.kind !== 'session_end') return;
  const prefix = `${e.sessionId}:`;
  for (const key of [...lists.keys()])
    if (key === e.sessionId || key.startsWith(prefix)) lists.delete(key);
}

/** Saves a list as the newest, then drops the oldest past LISTS_MAX. Mutates the local copy. */
function keepList(lists: Map<string, readonly Todo[]>, key: string, list: readonly Todo[]): void {
  lists.delete(key);
  lists.set(key, list);
  for (const old of lists.keys()) {
    if (lists.size <= LISTS_MAX) break;
    lists.delete(old);
  }
}

const isPrMerge = (e: RoomEvent): boolean =>
  e.effect?.kind === 'party' && e.effect.label === MERGE_PR;

interface Working {
  slots: number;
  lastSlot: number;
  tasksDone: number;
  sessions: number;
  day: number;
  daySessions: Set<string>;
  activeDays: number;
  streak: number;
  bestStreak: number;
  prsMerged: number;
  level: number;
  levelUps: LevelUp[];
  until: number;
}

function countDay(w: Working, e: RoomEvent): void {
  const day = localDayNumber(e.at);
  if (day !== w.day) {
    w.streak = day === w.day + 1 ? w.streak + 1 : 1;
    w.bestStreak = Math.max(w.bestStreak, w.streak);
    w.activeDays++;
    w.day = day;
    w.daySessions = new Set();
  }
  if (!w.daySessions.has(e.sessionId) && w.daySessions.size < DAY_SESSIONS_MAX) {
    w.daySessions.add(e.sessionId);
    w.sessions++;
  }
}

function countLevel(w: Working, at: number): void {
  const reached = levelForPoints(pointsOf(w)).level;
  for (let l = w.level + 1; l <= reached; l++) w.levelUps.push({ level: l, at });
  w.level = Math.max(w.level, reached);
}

/**
 * Folds events (sorted by time) into the tally. `github`: merged pull requests count only
 * while GitHub in the office is on. Returns a new accumulator.
 */
export function foldLevel(acc: LevelAcc, events: readonly RoomEvent[], github: boolean): LevelAcc {
  const t = acc.tally;
  const w: Working = {
    ...t,
    daySessions: new Set(t.daySessions),
    levelUps: [...t.levelUps],
  };
  const lists = new Map(acc.lists);
  for (const e of events) {
    const slot = Math.floor(e.at / LEVEL_SLOT_MS);
    if (slot > w.lastSlot) {
      w.slots++;
      w.lastSlot = slot;
    }
    countDay(w, e);
    if (github && isPrMerge(e)) w.prsMerged++;
    if (e.todos) {
      const prev = lists.get(agentKey(e)) ?? [];
      const next = applyTodoChange(prev, e.todos);
      keepList(lists, agentKey(e), next);
      w.tasksDone += newlyDone(prev, next);
    }
    forgetEnded(lists, e);
    w.until = Math.max(w.until, e.at);
    countLevel(w, e.at);
  }
  return { tally: { ...w, daySessions: [...w.daySessions] }, lists };
}

/** What GET /api/level answers. */
export interface LevelView {
  readonly level: number;
  readonly name: string;
  readonly points: number;
  /** Points where this level started, and where the next one starts (null at the top). */
  readonly from: number;
  readonly next: number | null;
  readonly nextName: string | null;
  /** 0..1 of the way to the next level (1 at the top). */
  readonly progress: number;
  readonly hours: number;
  readonly tasks: number;
  readonly sessions: number;
  readonly streak: number;
  readonly bestStreak: number;
  /** Pull requests merged (null while GitHub is off). */
  readonly prs: number | null;
  readonly levelUps: readonly LevelUp[];
}

export function levelView(t: LevelTally, github: boolean): LevelView {
  const points = pointsOf(t);
  const info = levelInfo(Math.max(t.level, levelForPoints(points).level));
  const nextInfo = info.level < MAX_LEVEL ? levelInfo(info.level + 1) : null;
  const span = nextInfo ? nextInfo.xp - info.xp : 1;
  const progress = nextInfo ? Math.min(1, Math.max(0, (points - info.xp) / span)) : 1;
  return {
    level: info.level,
    name: info.name,
    points,
    from: info.xp,
    next: nextInfo?.xp ?? null,
    nextName: nextInfo?.name ?? null,
    progress: Math.round(progress * 1000) / 1000,
    hours: Math.round((t.slots / 4) * 10) / 10,
    tasks: t.tasksDone,
    sessions: t.sessions,
    streak: t.streak,
    bestStreak: t.bestStreak,
    prs: github ? t.prsMerged : null,
    levelUps: t.levelUps,
  };
}

const n = z.number().int().nonnegative();
const LevelUpSchema = z.object({ level: z.number().int().min(2).max(MAX_LEVEL), at: n });

const TallySchema = z.object({
  until: n,
  slots: n,
  lastSlot: z.number().int().min(-1),
  tasksDone: n,
  sessions: n,
  day: z.number().int().min(-1),
  daySessions: z.array(z.string().max(200)).max(DAY_SESSIONS_MAX),
  activeDays: n,
  streak: n,
  bestStreak: n,
  prsMerged: n,
  level: z.number().int().min(1).max(MAX_LEVEL),
  levelUps: z.array(LevelUpSchema).max(MAX_LEVEL),
});

/** The saved tally; anything unreadable is null (the server then counts again from history). */
export function parseTally(value: unknown): LevelTally | null {
  const parsed = TallySchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

const ViewSchema = z.object({
  level: z.number().int().min(1).max(MAX_LEVEL),
  name: z.string().max(40),
  points: n,
  from: n,
  next: n.nullable(),
  nextName: z.string().max(40).nullable(),
  progress: z.number().min(0).max(1),
  hours: z.number().nonnegative(),
  tasks: n,
  sessions: n,
  streak: n,
  bestStreak: n,
  prs: n.nullable(),
  levelUps: z.array(LevelUpSchema).max(MAX_LEVEL),
});

/** The page checks what the server sent; anything malformed is null (never drawn). */
export function parseLevelView(value: unknown): LevelView | null {
  const parsed = ViewSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
