/** What the zoomed-in desk card shows. Pure: works on the state and log already on screen. */
import type { LogEntry } from '../../../src/shared/log';
import type { Agent, RoomState } from '../../../src/shared/state';
import type { Todo } from '../../../src/shared/todos';
import { monitorScreen } from '../monitor/view';
import type { Screen } from '../monitor/screen';
import { metaText } from './sidebar-meta';
import { resumeCommand } from '../../../src/shared/resume';
import { MOOD_TEXT, moodOf, quirkOf } from '../../../src/shared/personality';
import type { GithubPr } from '../../../src/shared/github';
import { deskPrLine } from './item-cards-github';

export const RECENT_MAX = 6;

export interface DeskCard {
  readonly title: string;
  readonly agentId: string | null;
  readonly who: string;
  /** "Opus 4.6 · $0.42 · 62% context left" */
  readonly meta: string;
  readonly doing: string;
  /** Why the stuck detector flags this agent, or null. */
  readonly stuck: string | null;
  /** The agent's latest short message, or null. */
  readonly thought: string | null;
  /** `cd … && claude --resume …`, or null (privacy mode, or it can't be built safely). */
  readonly resume: string | null;
  /** "Coffee lover · happy": the worker's quirk and how it feels right now. */
  readonly personality: string | null;
  readonly screen: Screen;
  /** The pull request for the agent's branch (GitHub in the office), or null. */
  readonly pr: { readonly text: string; readonly url: string } | null;
  readonly todos: readonly Todo[];
  readonly recent: readonly { readonly at: number; readonly text: string }[];
}

const STATUS_TEXT: Record<Agent['status'], string> = {
  idle: 'At the desk, idle',
  working: 'Working',
  asking: 'Waiting for you at the boss desk',
  error: 'Hit an error',
  done: 'Done, taking a break',
  break: 'Coffee break',
  lounging: 'Resting on the sofa',
  leaving: 'Heading out',
};

export function deskCard(
  state: RoomState,
  desk: number,
  log: readonly LogEntry[],
  isPrivate: boolean,
  now = Date.now(),
  /** The pull request for a folder's branch; never asked in privacy mode. */
  prFor: (cwd: string) => GithubPr | null = () => null,
): DeskCard {
  const agent = Object.values(state.agents).find(
    (a) => a.deskIndex === desk && a.status !== 'leaving',
  );
  const title = `Desk ${desk + 1}`;
  if (!agent)
    return {
      title,
      agentId: null,
      who: 'Free desk',
      meta: '',
      doing: 'Nobody works here right now.',
      stuck: null,
      thought: null,
      resume: null,
      personality: null,
      screen: monitorScreen({ detail: null }, isPrivate),
      pr: null,
      todos: [],
      recent: [],
    };
  const recent = log
    .filter((e) => e.agentId === agent.id)
    .slice(-RECENT_MAX)
    .reverse()
    .map((e) => ({ at: e.at, text: e.text }));
  return {
    title,
    agentId: agent.id,
    who: agent.name,
    meta: metaText(agent),
    doing: agent.activity?.label ?? STATUS_TEXT[agent.status],
    stuck: agent.stuck ? `Looks stuck: ${agent.stuck.text}` : null,
    thought: agent.thought,
    resume: isPrivate ? null : resumeCommand(agent.cwd, agent.sessionId),
    personality:
      agent.parentId === null
        ? `${quirkOf(agent.project).label} · ${MOOD_TEXT[moodOf(agent, now)]}`
        : null,
    screen: monitorScreen(agent, isPrivate),
    pr: isPrivate ? null : deskPrLine(prFor(agent.cwd)),
    todos: agent.todos,
    recent,
  };
}
