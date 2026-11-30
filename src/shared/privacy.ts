import type { ActivityKind } from './labels';
import type { LogEntry } from './log';
import type { Agent, RoomState } from './state';
import { privateWatch } from './stuck';

/** Shown instead of a permission question while privacy mode is on. */
export const PRIVATE_QUESTION = 'Needs your OK';

const KIND_LABEL: Record<ActivityKind, string> = {
  typing: 'Editing a file',
  reading: 'Reading a file',
  searching: 'Searching the code',
  terminal: 'Running a command',
  browsing: 'Browsing the web',
  mcp: 'Using a tool',
  delegating: 'Handing off work',
  planning: 'Planning',
  thinking: 'Thinking…',
  resting: 'Taking a break',
  other: 'Working',
};

/** Activity kind only: no file names, commands, queries or hosts. */
export const privateActivityLabel = (kind: ActivityKind): string => KIND_LABEL[kind];

function privateAgent(a: Agent): Agent {
  if (
    !a.activity &&
    a.question === null &&
    a.todos.length === 0 &&
    a.detail === null &&
    a.thought === null &&
    !a.effect?.label &&
    a.stuck === null &&
    a.watch.failLabel === null &&
    a.watch.editLabel === null
  )
    return a;
  return {
    ...a,
    effect: a.effect?.label ? { ...a.effect, label: null } : a.effect,
    activity: a.activity ? { ...a.activity, label: privateActivityLabel(a.activity.kind) } : null,
    question: a.question === null ? null : PRIVATE_QUESTION,
    todos: a.todos.map((t, i) => ({ ...t, text: `Task ${i + 1}` })),
    // The monitor zoom's code and commands never reach a privacy view.
    detail: null,
    thought: null,
    // The stuck line keeps its reason, never the command or file name.
    stuck: a.stuck ? { ...a.stuck, text: a.stuck.plain } : null,
    watch: privateWatch(a.watch),
  };
}

/** A copy of the room that is safe to show while screen sharing. */
export function privateState(state: RoomState): RoomState {
  const agents = Object.fromEntries(
    Object.entries(state.agents).map(([id, a]) => [id, privateAgent(a)]),
  );
  return { ...state, agents };
}

const activityText = (e: LogEntry): string =>
  e.activityKind ? privateActivityLabel(e.activityKind) : 'Working';

/** Log text without details; event kinds with fixed text keep it. */
export function privateLogText(e: LogEntry): string {
  switch (e.kind) {
    case 'tool_start':
      return activityText(e);
    case 'tool_fail':
      return `Failed: ${activityText(e)}`;
    case 'needs_boss':
      return PRIVATE_QUESTION;
    case 'subagent_start':
      return 'A helper joined';
    default:
      return e.text;
  }
}

export const privateLog = (entries: readonly LogEntry[]): LogEntry[] =>
  entries.map((e) => ({ ...e, text: privateLogText(e) }));
