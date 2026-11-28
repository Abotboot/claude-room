import { toRoomEvent } from '../../../src/shared/events';
import { toLogEntry } from '../../../src/shared/log';
import { createRoom, reduce, tick } from '../../../src/shared/reducer';
import type { RoomState } from '../../../src/shared/state';
import type { FeedHandlers } from './socket';

/**
 * Demo mode (?demo): fake hook events run through the real reducer, so the office can be
 * tried without Claude Code and used for screenshots.
 */
type Payload = Record<string, unknown>;

const PROJECTS = ['/work/shop-api', '/work/mobile-app', '/work/shop-api'];
const STEPS: Array<(s: string, cwd: string) => Payload> = [
  (s, cwd) => ({ session_id: s, cwd, hook_event_name: 'UserPromptSubmit' }),
  (s, cwd) => tool(s, cwd, 'EnterPlanMode', {}),
  (s, cwd) => todos(s, cwd, 0),
  (s, cwd) => tool(s, cwd, 'Read', { file_path: `${cwd}/src/auth/auth.service.ts` }),
  (s, cwd) => tool(s, cwd, 'Grep', { pattern: 'refreshToken' }),
  (s, cwd) => tool(s, cwd, 'Edit', { file_path: `${cwd}/src/auth/auth.service.ts` }),
  (s, cwd) => tool(s, cwd, 'Edit', { file_path: `${cwd}/src/auth/auth.controller.ts` }),
  (s, cwd) => todos(s, cwd, 1),
  (s, cwd) => tool(s, cwd, 'Bash', { command: 'npm test', description: 'Run unit tests' }),
  (s, cwd) => tool(s, cwd, 'WebSearch', { query: 'jwt refresh token rotation' }),
  (s, cwd) => tool(s, cwd, 'Write', { file_path: `${cwd}/src/auth/token.spec.ts` }),
  (s, cwd) => todos(s, cwd, 2),
  (s, cwd) => ({
    session_id: s,
    cwd,
    hook_event_name: 'PermissionRequest',
    tool_name: 'Bash',
    tool_input: { command: 'npm install jose' },
  }),
  (s, cwd) => ({ session_id: s, cwd, hook_event_name: 'PostToolUse', tool_name: 'Bash' }),
  (s, cwd) => ({
    session_id: s,
    cwd,
    hook_event_name: 'SubagentStart',
    agent_id: `${s}-r`,
    agent_type: 'code-reviewer',
  }),
  (s, cwd) => ({
    ...tool(s, cwd, 'Read', { file_path: `${cwd}/src/auth/auth.service.ts` }),
    agent_id: `${s}-r`,
  }),
  (s, cwd) => tool(s, cwd, 'Edit', { file_path: `${cwd}/src/app.module.ts` }),
  (s, cwd) => ({
    session_id: s,
    cwd,
    hook_event_name: 'PostToolUseFailure',
    tool_name: 'Bash',
    tool_input: { command: 'npm run lint' },
  }),
  (s, cwd) => ({ session_id: s, cwd, hook_event_name: 'SubagentStop', agent_id: `${s}-r` }),
  (s, cwd) => tool(s, cwd, 'Bash', { command: 'git commit -m "fix: rotate refresh tokens"' }),
  (s, cwd) => todos(s, cwd, 4),
  (s, cwd) => ({ session_id: s, cwd, hook_event_name: 'Stop' }),
];

const TASKS = ['Read the auth code', 'Rotate refresh tokens', 'Write token tests', 'Run lint'];
/** Demo todo list after `done` tasks are finished (the next one is in progress). */
function todos(s: string, cwd: string, done: number): Payload {
  const list = TASKS.map((content, i) => ({
    content,
    activeForm: content,
    status: i < done ? 'completed' : i === done ? 'in_progress' : 'pending',
  }));
  return tool(s, cwd, 'TodoWrite', { todos: list });
}
const BOSS_STEP = STEPS.findIndex((make) => make('', '').hook_event_name === 'PermissionRequest');

function tool(s: string, cwd: string, name: string, input: Payload): Payload {
  return { session_id: s, cwd, hook_event_name: 'PreToolUse', tool_name: name, tool_input: input };
}

export function startDemo(handlers: FeedHandlers): () => void {
  let state: RoomState = createRoom();
  handlers.onStatus('live');
  const timers: ReturnType<typeof setTimeout>[] = [];

  const push = (payload: Payload) => {
    const event = toRoomEvent(payload, Date.now());
    if (!event) return;
    state = reduce(state, event);
    handlers.onState(state);
    const entry = toLogEntry(event, state);
    if (entry) handlers.onLog([entry]);
  };

  PROJECTS.forEach((cwd, i) => {
    const session = `demo-${i}`;
    let step = (i * 5) % STEPS.length;
    const loop = () => {
      const make = STEPS[step % STEPS.length];
      if (make) push(make(session, cwd));
      const waitingForBoss = step % STEPS.length === BOSS_STEP;
      step++;
      timers.push(setTimeout(loop, waitingForBoss ? 7000 : 1800 + ((i * 977 + step * 431) % 2200)));
    };
    timers.push(
      setTimeout(
        () => push({ session_id: session, cwd, hook_event_name: 'SessionStart' }),
        300 + i * 900,
      ),
    );
    timers.push(setTimeout(loop, 1500 + i * 1100));
  });
  const ticker = setInterval(() => {
    const next = tick(state, Date.now());
    if (next !== state) handlers.onState((state = next));
  }, 1000);

  return () => {
    timers.forEach(clearTimeout);
    clearInterval(ticker);
  };
}
