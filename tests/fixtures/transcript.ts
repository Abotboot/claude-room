/**
 * SYNTHETIC transcript lines that mirror the shape of Claude Code session logs
 * (~/.claude/projects/<project>/<session>.jsonl). No real content.
 */
const base = {
  parentUuid: 'p-1',
  isSidechain: false,
  userType: 'external',
  cwd: '/home/dev/shop',
  sessionId: 'sess-1',
  version: '9.9.9',
  gitBranch: 'main',
  timestamp: '2026-01-01T00:00:00.000Z',
};

interface AssistantOpts {
  id?: string;
  model?: string;
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
  content?: unknown[];
  sidechain?: boolean;
}

export function assistantLine(o: AssistantOpts = {}): string {
  return JSON.stringify({
    ...base,
    isSidechain: o.sidechain ?? false,
    type: 'assistant',
    uuid: `u-${o.id ?? 'msg_1'}`,
    message: {
      model: o.model ?? 'claude-sonnet-4-6',
      id: o.id ?? 'msg_1',
      type: 'message',
      role: 'assistant',
      content: o.content ?? [{ type: 'text', text: 'hello' }],
      stop_reason: 'end_turn',
      usage: {
        input_tokens: o.input ?? 10,
        cache_creation_input_tokens: o.cacheWrite ?? 100,
        cache_read_input_tokens: o.cacheRead ?? 1_000,
        output_tokens: o.output ?? 50,
        service_tier: 'standard',
        cache_creation: { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: 0 },
      },
    },
  });
}

export const todoWriteUse = (todos: unknown) => ({
  type: 'tool_use',
  id: 'toolu_1',
  name: 'TodoWrite',
  input: { todos },
});

export const taskCreateUse = (subject: string) => ({
  type: 'tool_use',
  id: 'toolu_2',
  name: 'TaskCreate',
  input: { subject, description: 'synthetic', activeForm: `Doing ${subject}` },
});

export const taskUpdateUse = (taskId: string, patch: Record<string, unknown>) => ({
  type: 'tool_use',
  id: 'toolu_3',
  name: 'TaskUpdate',
  input: { taskId, ...patch },
});

export const userLine = JSON.stringify({
  ...base,
  type: 'user',
  uuid: 'u-user',
  message: { role: 'user', content: 'do the thing' },
});

export const summaryLine = JSON.stringify({ type: 'ai-title', aiTitle: 'x', sessionId: 'sess-1' });
