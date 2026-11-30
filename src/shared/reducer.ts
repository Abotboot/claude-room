import type { Decision } from './approvals';
import type { RoomEvent } from './events';
import type { Activity } from './labels';
import type { Agent, RoomState } from './state';
import type { AgentMeta } from './transcript-meta';
import { applyTodoChange, newlyDone, todosFromMeta } from './todos';
import { freshWatch, observe, pauseWatch, resumeWatch, stuckOf, type Watch } from './stuck';

export const DEFAULT_DESKS = 6;
/** How long a leaving agent stays so the client can animate the exit. */
export const LEAVE_MS = 5_000;
/** No events for this long → agent is shown as idle. */
export const STALE_MS = 30 * 60_000;
/** No events for this long → agent is removed (session probably killed). */
export const GONE_MS = 2 * 60 * 60_000;

const THINKING: Activity = { kind: 'thinking', label: 'Thinking…' };
const READY: Activity = { kind: 'resting', label: 'Ready for the next task' };
const DONE: Activity = { kind: 'resting', label: 'Done! Coffee time' };
const COMPACTING: Activity = { kind: 'resting', label: 'Compacting memory…' };
const LOUNGING: Activity = { kind: 'resting', label: 'Idle, resting on the sofa' };
const STARTING: Activity = { kind: 'thinking', label: 'Starting a task' };

export function createRoom(deskCount = DEFAULT_DESKS): RoomState {
  return { agents: {}, bossQueue: [], deskCount };
}

export const agentKey = (e: RoomEvent): string =>
  e.agentId ? `${e.sessionId}:${e.agentId}` : e.sessionId;

/** A project's own desk: the same one every session, so its worker feels like "theirs". */
export function homeDesk(project: string, deskCount: number): number {
  if (deskCount <= 0) return 0;
  let h = 0x811c9dc5; // FNV-1a
  for (let i = 0; i < project.length; i++) h = Math.imul(h ^ project.charCodeAt(i), 0x01000193);
  return (h >>> 0) % deskCount;
}

/** The project's home desk if free, else the next free one after it, else -1 (the lounge). */
function freeDesk(state: RoomState, project: string): number {
  const used = new Set(Object.values(state.agents).map((a) => a.deskIndex));
  const home = homeDesk(project, state.deskCount);
  for (let k = 0; k < state.deskCount; k++) {
    const i = (home + k) % state.deskCount;
    if (!used.has(i)) return i;
  }
  return -1;
}

function mainName(state: RoomState, project: string): string {
  const same = Object.values(state.agents).filter((a) => !a.parentId && a.project === project);
  return same.length === 0 ? project : `${project} #${same.length + 1}`;
}

function newAgent(state: RoomState, e: RoomEvent, id: string): Agent {
  const isSub = e.agentId !== null;
  return {
    id,
    sessionId: e.sessionId,
    parentId: isSub ? e.sessionId : null,
    name: isSub ? (e.agentType ?? 'helper') : mainName(state, e.project),
    project: e.project,
    cwd: e.cwd,
    status: 'idle',
    activity: null,
    question: null,
    deskIndex: freeDesk(state, e.project),
    createdAt: e.at,
    updatedAt: e.at,
    waitingSince: null,
    toolCount: 0,
    detail: null,
    watch: freshWatch(e.at),
    thought: null,
    stuck: null,
    model: isSub ? null : e.model,
    usage: null,
    todos: [],
    effect: null,
  };
}

const withAgent = (state: RoomState, agent: Agent): RoomState => ({
  ...state,
  agents: { ...state.agents, [agent.id]: agent },
});

const leaveQueue = (state: RoomState, id: string): RoomState =>
  state.bossQueue.includes(id)
    ? { ...state, bossQueue: state.bossQueue.filter((q) => q !== id) }
    : state;

const joinQueue = (state: RoomState, id: string): RoomState =>
  state.bossQueue.includes(id) ? state : { ...state, bossQueue: [...state.bossQueue, id] };

/** Patch for an agent going back to work (clears any boss question). */
const back = (patch: Partial<Agent>): Partial<Agent> => ({
  question: null,
  waitingSince: null,
  ...patch,
});

function patchFor(e: RoomEvent, a: Agent): Partial<Agent> | null {
  switch (e.kind) {
    case 'session_start':
      return back({ status: 'idle', activity: null, model: a.model ?? e.model });
    case 'prompt':
      return back({ status: 'working', activity: e.activity ?? THINKING });
    case 'tool_start':
      return back({
        status: 'working',
        activity: e.activity,
        toolCount: a.toolCount + 1,
        todos: e.todos ? applyTodoChange(a.todos, e.todos) : a.todos,
        detail: e.detail ?? a.detail,
      });
    case 'tool_end':
      return back({ status: 'working' });
    case 'tool_fail':
      return back({ status: 'error' });
    case 'needs_boss':
      return a.status === 'asking'
        ? {}
        : {
            status: 'asking',
            question: e.message,
            waitingSince: e.at,
            detail: e.detail ?? a.detail,
          };
    case 'idle_prompt':
      return a.status === 'asking' ? {} : { activity: READY };
    case 'subagent_start':
      return back({ status: 'working', activity: STARTING });
    case 'subagent_stop':
    case 'session_end':
      return back({ status: 'leaving' });
    case 'stop':
      return back({ status: 'done', activity: DONE });
    case 'compact':
      return back({ status: 'break', activity: COMPACTING });
    case 'teammate_idle':
      return back({ status: 'lounging', activity: LOUNGING });
    default:
      return null;
  }
}

function leaveWithChildren(state: RoomState, sessionId: string, at: number): RoomState {
  const agents = Object.fromEntries(
    Object.entries(state.agents).map(([id, a]) => [
      id,
      a.sessionId === sessionId && a.status !== 'leaving'
        ? { ...a, status: 'leaving' as const, question: null, waitingSince: null, updatedAt: at }
        : a,
    ]),
  );
  const bossQueue = state.bossQueue.filter((id) => agents[id]?.sessionId !== sessionId);
  return { ...state, agents, bossQueue };
}

/** Waiting for your answer pauses the stuck clock; answering starts it again. */
function askingWatch(w: Watch, before: Agent['status'], after: Agent['status'], at: number): Watch {
  if (after === 'asking' && before !== 'asking') return pauseWatch(w, at);
  if (before === 'asking' && after !== 'asking') return resumeWatch(w, at);
  return w;
}

export function reduce(state: RoomState, e: RoomEvent): RoomState {
  if (e.kind === 'unknown') return state;
  const id = agentKey(e);
  const existing = state.agents[id];
  if (existing?.status === 'leaving') return state;

  if (e.kind === 'session_end' && !e.agentId) return leaveWithChildren(state, e.sessionId, e.at);

  const agent = existing ?? newAgent(state, e, id);
  const patch = patchFor(e, agent);
  if (!patch) return state;

  const effect = e.effect ? { ...e.effect, at: e.at } : agent.effect;
  const moved: Agent = { ...agent, ...patch, effect, updatedAt: e.at };
  const todoDone = newlyDone(agent.todos, moved.todos) > 0;
  const watch = askingWatch(observe(agent.watch, e, todoDone), agent.status, moved.status, e.at);
  const next: Agent = {
    ...moved,
    watch,
    stuck: stuckOf(watch, { status: moved.status, now: e.at }),
  };
  const placed = withAgent(state, next);
  return next.status === 'asking' ? joinQueue(placed, id) : leaveQueue(placed, id);
}

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Transcript meta (model, usage, todos) for a session's main agent. Never creates agents. */
export function applyMeta(state: RoomState, sessionId: string, meta: AgentMeta): RoomState {
  const agent = state.agents[sessionId];
  if (!agent || agent.status === 'leaving') return state;
  // Hook events keep the list live; a transcript with no list yet (null) never wipes it,
  // but a list the agent really emptied clears the board.
  const todos = meta.todos === null ? agent.todos : todosFromMeta(meta.todos);
  const thought = meta.thought === undefined ? agent.thought : meta.thought;
  const next: Agent = {
    ...agent,
    model: meta.model ?? agent.model,
    usage: meta.usage,
    todos,
    thought,
  };
  const same =
    agent.model === next.model &&
    agent.thought === next.thought &&
    sameJson(agent.usage, next.usage) &&
    sameJson(agent.todos, next.todos);
  return same ? state : withAgent(state, next);
}

/** The boss answered from the screen: the agent leaves the queue and gets back to work. */
export function resolveAsk(
  state: RoomState,
  id: string,
  decision: Decision,
  at: number,
): RoomState {
  const agent = state.agents[id];
  if (!agent || agent.status !== 'asking') return state;
  const activity = decision === 'allow' ? agent.activity : THINKING;
  const next: Agent = {
    ...agent,
    ...back({ status: 'working', activity }),
    watch: resumeWatch(agent.watch, at),
    updatedAt: at,
  };
  return leaveQueue(withAgent(state, next), id);
}

const RESTING: ReadonlySet<Agent['status']> = new Set(['leaving', 'done', 'idle']);

/** A main agent with helpers still at work is waiting on them (helpers never wait on helpers). */
const helpersBusy = (state: RoomState, a: Agent): boolean =>
  a.parentId === null &&
  Object.values(state.agents).some(
    (c) => c.parentId === a.sessionId && c.id !== a.id && !RESTING.has(c.status),
  );

/** Time-based cleanup: finish exits, idle quiet agents, drop dead sessions. */
export function tick(state: RoomState, now: number): RoomState {
  let changed = false;
  const agents: Record<string, Agent> = {};
  for (const [id, a] of Object.entries(state.agents)) {
    const quiet = now - a.updatedAt;
    if ((a.status === 'leaving' && quiet > LEAVE_MS) || quiet > GONE_MS) {
      changed = true;
      continue;
    }
    if (quiet > STALE_MS && a.status !== 'idle' && a.status !== 'asking') {
      agents[id] = { ...a, status: 'idle', activity: null, stuck: null };
      changed = true;
      continue;
    }
    // "Nothing new" grows with time, not with events.
    const stuck = stuckOf(a.watch, {
      status: a.status,
      now,
      waitingOnHelpers: helpersBusy(state, a),
    });
    if (stuck?.text !== a.stuck?.text) {
      agents[id] = { ...a, stuck };
      changed = true;
      continue;
    }
    agents[id] = a;
  }
  if (!changed) return state;
  return { ...state, agents, bossQueue: state.bossQueue.filter((id) => id in agents) };
}
