/**
 * "Hide project names" (inside privacy mode): repo folder names can name a client. Each project
 * gets a stable code name from a hash of its name, so labels don't shift as projects come and go.
 */
import type { LogEntry } from './log';
import type { Agent, RoomState } from './state';

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export const codeName = (project: string): string => `Project ${100 + (hash(project) % 900)}`;

/** "shop" → "Project 417", "shop #2" → "Project 417 #2"; other names (subagent types) stay. */
export function hideName(name: string, project: string): string {
  if (name === project) return codeName(project);
  if (name.startsWith(`${project} #`)) return `${codeName(project)}${name.slice(project.length)}`;
  return name.includes(project) ? codeName(project) : name;
}

const hideAgent = (a: Agent): Agent => ({
  ...a,
  project: codeName(a.project),
  name: hideName(a.name, a.project),
  cwd: '',
  // The latest message is free text: it can name the project, so it never goes out.
  thought: null,
});

export function anonymizeState(state: RoomState): RoomState {
  const agents = Object.fromEntries(
    Object.entries(state.agents).map(([id, a]) => [id, hideAgent(a)]),
  );
  return { ...state, agents };
}

export const anonymizeLog = (entries: readonly LogEntry[]): LogEntry[] =>
  entries.map((e) => ({
    ...e,
    project: codeName(e.project),
    agentName: hideName(e.agentName, e.project),
    text: e.text.split(e.project).join(codeName(e.project)),
  }));
