import { redactSecrets } from './redact';

export type ActivityKind =
  | 'thinking'
  | 'typing'
  | 'reading'
  | 'searching'
  | 'terminal'
  | 'browsing'
  | 'mcp'
  | 'delegating'
  | 'planning'
  | 'resting'
  | 'other';

export interface Activity {
  readonly kind: ActivityKind;
  readonly label: string;
  readonly tool?: string;
}

export const MAX_LABEL = 40;

/** Redacts secrets first so a cut can never leave half a token on screen. */
export function truncate(text: string, max = MAX_LABEL): string {
  const flat = redactSecrets(text).replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
}

type Input = Record<string, unknown>;

const str = (input: Input, key: string): string | null => {
  const v = input[key];
  return typeof v === 'string' && v.length > 0 ? v : null;
};

export const baseName = (path: string): string => {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
};

const fileLabel = (verb: string, input: Input, key = 'file_path'): string => {
  const p = str(input, key);
  return p ? `${verb} ${baseName(p)}` : `${verb} a file`;
};

const hostOf = (url: string | null): string | null => {
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
};

/** Server name of an mcp__<server>__<tool> name, without connector prefixes ('' if missing). */
export const mcpServerName = (tool: string): string =>
  (tool.split('__')[1] ?? '')
    // Strip connector prefixes: claude_ai_<Name> and plugin_<plugin>_<server>.
    .replace(/^claude_ai_/, '')
    .replace(/^plugin_[^_]+_/, '')
    .replace(/_/g, ' ')
    .trim();

const mcpLabel = (tool: string): string => {
  const action = tool.split('__').slice(2).join(' ').replace(/[_-]/g, ' ');
  return `${mcpServerName(tool) || 'mcp'}: ${action}`;
};

type Describer = (input: Input) => Omit<Activity, 'tool'>;

const DESCRIBERS: Record<string, Describer> = {
  Edit: (i) => ({ kind: 'typing', label: fileLabel('Editing', i) }),
  MultiEdit: (i) => ({ kind: 'typing', label: fileLabel('Editing', i) }),
  Write: (i) => ({ kind: 'typing', label: fileLabel('Writing', i) }),
  NotebookEdit: (i) => ({ kind: 'typing', label: fileLabel('Editing', i, 'notebook_path') }),
  Read: (i) => ({ kind: 'reading', label: fileLabel('Reading', i) }),
  Grep: (i) => ({ kind: 'searching', label: `Searching: ${str(i, 'pattern') ?? 'code'}` }),
  Glob: (i) => ({ kind: 'searching', label: `Finding files: ${str(i, 'pattern') ?? '*'}` }),
  Bash: (i) => ({
    kind: 'terminal',
    label: str(i, 'description') ?? `$ ${str(i, 'command') ?? 'command'}`,
  }),
  WebSearch: (i) => ({ kind: 'browsing', label: `Searching web: ${str(i, 'query') ?? ''}` }),
  WebFetch: (i) => {
    const host = hostOf(str(i, 'url'));
    return { kind: 'browsing', label: host ? `Reading ${host}` : 'Reading a web page' };
  },
  Task: (i) => {
    const d = str(i, 'description');
    return { kind: 'delegating', label: d ? `Delegating: ${d}` : 'Delegating work' };
  },
  TodoWrite: () => ({ kind: 'planning', label: 'Updating todo list' }),
  TaskCreate: () => ({ kind: 'planning', label: 'Adding a task' }),
  TaskUpdate: () => ({ kind: 'planning', label: 'Updating a task' }),
  EnterPlanMode: () => ({ kind: 'planning', label: 'Drawing up a plan' }),
  ExitPlanMode: () => ({ kind: 'planning', label: 'Presenting the plan' }),
};
DESCRIBERS.Agent = DESCRIBERS.Task as Describer;
DESCRIBERS.SendMessage = (i) => {
  const to = messageTarget(i);
  return { kind: 'delegating', label: to === '*' ? 'Note to the team' : `Note to ${to}` };
};

const DELEGATION_TOOLS = new Set(['Task', 'Agent']);

/** SendMessage names its recipient in `recipient` (or older `to`); no name means a broadcast. */
function messageTarget(input: Input): string {
  return str(input, 'recipient') ?? str(input, 'to') ?? '*';
}

/** Who a note-like tool call is addressed to, or null when the tool sends no note. */
export function noteRecipient(tool: string, rawInput: unknown): string | null {
  const input: Input = rawInput && typeof rawInput === 'object' ? (rawInput as Input) : {};
  if (tool === 'SendMessage') return truncate(messageTarget(input));
  if (DELEGATION_TOOLS.has(tool)) return truncate(str(input, 'subagent_type') ?? 'helper');
  return null;
}

export function describeTool(tool: string, rawInput: unknown): Activity {
  const input: Input = rawInput && typeof rawInput === 'object' ? (rawInput as Input) : {};
  const describer = DESCRIBERS[tool];
  if (describer) {
    const { kind, label } = describer(input);
    return { kind, label: truncate(label), tool };
  }
  if (tool.startsWith('mcp__')) return { kind: 'mcp', label: truncate(mcpLabel(tool)), tool };
  return { kind: 'other', label: truncate(`Using ${tool}`), tool };
}
