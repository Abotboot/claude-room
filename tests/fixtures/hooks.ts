// Sample hook payloads shaped like real Claude Code hook stdin JSON.
const base = {
  session_id: 'sess-1',
  transcript_path: '/home/dev/.claude/projects/-home-dev-shop/sess-1.jsonl',
  cwd: '/home/dev/shop',
};

export const hooks = {
  sessionStart: { ...base, hook_event_name: 'SessionStart', source: 'startup' },
  sessionEnd: { ...base, hook_event_name: 'SessionEnd', reason: 'exit' },
  prompt: { ...base, hook_event_name: 'UserPromptSubmit', prompt: 'fix the login bug' },
  editStart: {
    ...base,
    hook_event_name: 'PreToolUse',
    tool_name: 'Edit',
    tool_input: {
      file_path: '/home/dev/shop/src/auth/auth.service.ts',
      old_string: 'a',
      new_string: 'b',
    },
  },
  editEnd: {
    ...base,
    hook_event_name: 'PostToolUse',
    tool_name: 'Edit',
    tool_input: { file_path: '/home/dev/shop/src/auth/auth.service.ts' },
    tool_response: { success: true },
  },
  bashStart: {
    ...base,
    hook_event_name: 'PreToolUse',
    tool_name: 'Bash',
    tool_input: { command: 'npm test', description: 'Run unit tests' },
  },
  bashFail: {
    ...base,
    hook_event_name: 'PostToolUseFailure',
    tool_name: 'Bash',
    tool_input: { command: 'npm test' },
    error: 'exit code 1',
  },
  permission: {
    ...base,
    hook_event_name: 'PermissionRequest',
    tool_name: 'Bash',
    tool_input: { command: 'npm install left-pad' },
  },
  notifyPermission: {
    ...base,
    hook_event_name: 'Notification',
    message: 'Claude needs your permission to use Bash',
    notification_type: 'permission_prompt',
  },
  notifyIdle: {
    ...base,
    hook_event_name: 'Notification',
    message: 'Claude is waiting for your input',
  },
  subStart: {
    ...base,
    hook_event_name: 'SubagentStart',
    agent_id: 'agent-a1',
    agent_type: 'code-reviewer',
  },
  subTool: {
    ...base,
    hook_event_name: 'PreToolUse',
    agent_id: 'agent-a1',
    tool_name: 'Read',
    tool_input: { file_path: '/home/dev/shop/README.md' },
  },
  subStop: { ...base, hook_event_name: 'SubagentStop', agent_id: 'agent-a1' },
  stop: { ...base, hook_event_name: 'Stop', stop_hook_active: false },
  compact: { ...base, hook_event_name: 'PreCompact', trigger: 'auto' },
  teammateIdle: {
    ...base,
    hook_event_name: 'TeammateIdle',
    teammate_name: 'researcher',
    team_name: 'shop-team',
  },
  sendMessage: {
    ...base,
    hook_event_name: 'PreToolUse',
    tool_name: 'SendMessage',
    tool_input: { type: 'message', recipient: 'researcher', content: 'Can you check the API?' },
  },
  taskStart: {
    ...base,
    hook_event_name: 'PreToolUse',
    tool_name: 'Task',
    tool_input: { description: 'Review auth', subagent_type: 'code-reviewer', prompt: 'review' },
  },
} as const;

export const withSession = <T extends object>(payload: T, session_id: string, cwd = base.cwd) => ({
  ...payload,
  session_id,
  cwd,
});
