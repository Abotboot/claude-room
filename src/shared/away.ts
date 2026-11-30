/**
 * "While you were away": what happened in the office between the last time you looked and
 * now, computed from the real event history. Pure; the card and its wording live elsewhere.
 */
import type { RoomEvent } from './events';
import { truncate } from './labels';
import { redactSecrets } from './redact';
import type { Agent } from './state';
import { applyTodoChange, newlyDone, type Todo } from './todos';
import type { GithubChange } from './away-github';

/** Shorter breaks than this get no card. */
export const AWAY_MIN_MS = 20 * 60_000;
/** How many agents or failures the card lists by name before "and N more". */
export const AWAY_TOP = 3;
const FAIL_TEXT_MAX = 80;
/** Less than a cent is not worth a line. */
const MIN_COST = 0.01;

/** Who a line is about: opens the monitor while the agent is still here, else its conversation. */
export interface AwayAgent {
  readonly id: string;
  readonly sessionId: string;
  readonly name: string;
  readonly sub: boolean;
  /** Still in the office now. */
  readonly here: boolean;
}

export interface AwayFinished {
  readonly agent: AwayAgent;
  readonly at: number;
}

export interface AwayWaiting {
  readonly agent: AwayAgent;
  readonly since: number;
}

export interface AwayFailure {
  /** First line of what failed, redacted and short. */
  readonly text: string;
  readonly count: number;
  /** The agent it last happened to. */
  readonly agent: AwayAgent;
}

export interface AwaySummary {
  readonly from: number;
  readonly to: number;
  readonly finished: readonly AwayFinished[];
  readonly waiting: readonly AwayWaiting[];
  readonly failCount: number;
  readonly failures: readonly AwayFailure[];
  readonly tasksDone: number;
  /** The agent that finished the most tasks (null when none). */
  readonly tasksBy: AwayAgent | null;
  readonly github: readonly GithubChange[];
  /** Spent while away, in USD (null when not known). */
  readonly costUsd: number | null;
  /** Not every event could be read (a very busy break): the counts may be low. */
  readonly partial: boolean;
}

export interface AwayInput {
  /**
   * Stored events, oldest first: the window [from, to] plus a short lookback before `from`,
   * which only sets each agent's todo list as it was when you left.
   */
  readonly events: readonly RoomEvent[];
  readonly from: number;
  readonly to: number;
  /** The office now (live state): names, and who is waiting for you. */
  readonly agents: readonly Agent[];
  readonly github?: readonly GithubChange[];
  readonly costUsd?: number | null;
  /** The history was cut short (too many events to read them all). */
  readonly partial?: boolean;
}

type Agents = ReadonlyMap<string, Agent>;

/** The same key the reducer gives an agent (a helper is session:agent). */
const agentKey = (e: RoomEvent): string =>
  e.agentId ? `${e.sessionId}:${e.agentId}` : e.sessionId;

function agentOf(e: RoomEvent, here: Agents): AwayAgent {
  const id = agentKey(e);
  const live = here.get(id);
  const sub = e.agentId !== null;
  return {
    id,
    sessionId: e.sessionId,
    name: live?.name ?? (sub ? (e.agentType ?? 'helper') : e.project || 'an agent'),
    sub,
    here: live !== undefined,
  };
}

/** Each agent once, at its latest stop or session end in the window, newest first. */
function finishedIn(events: readonly RoomEvent[], here: Agents): AwayFinished[] {
  const last = new Map<string, AwayFinished>();
  for (const e of events)
    if (e.kind === 'stop' || e.kind === 'session_end')
      last.set(agentKey(e), { agent: agentOf(e, here), at: e.at });
  return [...last.values()].sort((a, b) => b.at - a.at);
}

/** Agents asking you something now, oldest question first. */
function waitingNow(agents: readonly Agent[]): AwayWaiting[] {
  return agents
    .filter((a) => a.status === 'asking' && a.waitingSince !== null)
    .map((a) => ({
      agent: {
        id: a.id,
        sessionId: a.sessionId,
        name: a.name,
        sub: a.parentId !== null,
        here: true,
      },
      since: a.waitingSince ?? 0,
    }))
    .sort((a, b) => a.since - b.since);
}

/** The first line of a failure, with secrets hidden. */
export function failureText(e: RoomEvent): string {
  const raw = e.message ?? e.activity?.label ?? 'A step failed';
  const first = raw.split(/\r?\n/).find((l) => l.trim() !== '') ?? 'A step failed';
  return truncate(redactSecrets(first.trim()), FAIL_TEXT_MAX);
}

function failuresIn(events: readonly RoomEvent[], here: Agents): AwayFailure[] {
  const by = new Map<string, AwayFailure>();
  for (const e of events) {
    if (e.kind !== 'tool_fail') continue;
    const text = failureText(e);
    const prev = by.get(text);
    by.set(text, { text, count: (prev?.count ?? 0) + 1, agent: agentOf(e, here) });
  }
  return [...by.values()].sort((a, b) => b.count - a.count).slice(0, AWAY_TOP);
}

/**
 * Tasks that moved into Done while you were away. Each agent's list is replayed from the
 * events before `from` (the lookback) so the first completion in the window counts too;
 * never from the live list, which is already the end state.
 */
function tasksIn(
  events: readonly RoomEvent[],
  from: number,
  here: Agents,
): Pick<AwaySummary, 'tasksDone' | 'tasksBy'> {
  const lists = new Map<string, readonly Todo[]>();
  const done = new Map<string, { n: number; agent: AwayAgent }>();
  for (const e of events) {
    if (!e.todos) continue;
    const id = agentKey(e);
    const prev = lists.get(id) ?? [];
    const next = applyTodoChange(prev, e.todos);
    lists.set(id, next);
    const n = e.at >= from ? newlyDone(prev, next) : 0;
    if (n > 0) done.set(id, { n: (done.get(id)?.n ?? 0) + n, agent: agentOf(e, here) });
  }
  const all = [...done.values()];
  const best = all.reduce<(typeof all)[number] | null>((b, d) => (!b || d.n > b.n ? d : b), null);
  return { tasksDone: all.reduce((s, d) => s + d.n, 0), tasksBy: best?.agent ?? null };
}

/** What happened between `from` and `to`, or null when nothing worth a card did. */
export function awaySummary(input: AwayInput): AwaySummary | null {
  const { from, to } = input;
  const events = input.events.filter((e) => e.at >= from && e.at <= to);
  const here: Agents = new Map(input.agents.map((a) => [a.id, a]));
  const finished = finishedIn(events, here);
  const waiting = waitingNow(input.agents);
  const failCount = events.filter((e) => e.kind === 'tool_fail').length;
  const tasks = tasksIn(
    input.events.filter((e) => e.at <= to),
    from,
    here,
  );
  const github = input.github ?? [];
  const cost = input.costUsd ?? null;
  const costUsd = cost !== null && Number.isFinite(cost) && cost >= MIN_COST ? cost : null;
  const newWait = waiting.some((w) => w.since >= from);
  const happened =
    finished.length > 0 ||
    newWait ||
    failCount > 0 ||
    tasks.tasksDone > 0 ||
    github.length > 0 ||
    costUsd !== null;
  if (!happened) return null;
  const failures = failuresIn(events, here);
  const partial = input.partial === true;
  return { from, to, finished, waiting, failCount, failures, ...tasks, github, costUsd, partial };
}
