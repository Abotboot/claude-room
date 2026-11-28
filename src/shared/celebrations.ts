import { mcpServerName, truncate } from './labels';

/**
 * Little moments worth showing in the office, detected from tool calls. Pure and table driven:
 * every Bash command rule lives in COMMAND_RULES below.
 */
export const EFFECT_KINDS = [
  'tests_pass',
  'tests_fail',
  'commit',
  'push',
  'build_ok',
  'courier',
] as const;
export type EffectKind = (typeof EFFECT_KINDS)[number];

export interface RoomEffect {
  readonly kind: EffectKind;
  /** Courier package label (short MCP server name); null for the other effects. */
  readonly label: string | null;
}

/** Which hook a tool event came from: PreToolUse, PostToolUse or PostToolUseFailure. */
export type ToolPhase = 'start' | 'end' | 'fail';

export type CommandKind = 'push' | 'commit' | 'tests' | 'build';

export interface CommandRule {
  readonly kind: CommandKind;
  /** Each pattern is tested against one simple command (a segment between &&, ||, ;, |). */
  readonly patterns: readonly RegExp[];
  /** Segments that look like a match but must not count (e.g. a dry run). */
  readonly unless?: RegExp;
  readonly onEnd: EffectKind | null;
  readonly onFail: EffectKind | null;
}

/** Commands are capped before matching so a huge payload can never make this slow. */
export const MAX_COMMAND_SCAN = 2_000;
/** Longest package label a courier carries. */
export const COURIER_LABEL_MAX = 12;

const GIT = String.raw`git(?:\s+-[cC]\s+\S+)*\s+`;
const JS_PM = String.raw`(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?`;
const JS_EXEC = String.raw`(?:(?:npx|bunx)\s+|(?:pnpm|yarn)\s+(?:exec\s+|dlx\s+)?)?`;
const PY_RUN = String.raw`(?:(?:uv|poetry|pipenv|hatch)\s+run\s+)?(?:python3?\s+-m\s+)?`;

/** The one table of celebration matchers, highest priority first. */
export const COMMAND_RULES: readonly CommandRule[] = [
  {
    kind: 'push',
    patterns: [new RegExp(`^${GIT}push\\b`)],
    unless: /\s(?:--dry-run|-n)\b/,
    onEnd: 'push',
    onFail: null,
  },
  {
    kind: 'commit',
    patterns: [new RegExp(`^${GIT}commit\\b`)],
    onEnd: 'commit',
    onFail: null,
  },
  {
    kind: 'tests',
    patterns: [
      new RegExp(`^${JS_PM}test(?=$|[\\s:])`),
      new RegExp(`^${JS_EXEC}(?:vitest|jest)\\b`),
      new RegExp(`^${PY_RUN}pytest\\b`),
      /^(?:go|cargo)\s+test\b/,
    ],
    onEnd: 'tests_pass',
    onFail: 'tests_fail',
  },
  {
    kind: 'build',
    patterns: [
      new RegExp(`^${JS_PM}build(?=$|[\\s:])`),
      new RegExp(`^${JS_EXEC}(?:vite|next|astro|nuxt)\\s+build\\b`),
      /^(?:cargo|go|swift|dotnet|docker)\s+build\b/,
      /^make(?:\s+(?:build|all))?$/,
      /^(?:\.\/)?gradlew?\s+(?:build|assemble)\b/,
      /^mvn\s+(?:clean\s+)?(?:package|install|verify)\b/,
    ],
    onEnd: 'build_ok',
    onFail: null,
  },
];

const ENV_PREFIX = /^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)+/;
const WRAPPER_PREFIX = /^(?:\(\s*|time\s+)+/;

/** Simple commands in a shell line, without env assignments, subshell parens or `time`. */
export function splitCommand(command: string): string[] {
  return command
    .split(/&&|\|\||[;|\n]/)
    .map((seg) =>
      seg.trim().replace(WRAPPER_PREFIX, '').replace(ENV_PREFIX, '').replace(/\)+$/, '').trim(),
    )
    .filter((seg) => seg.length > 0);
}

const ruleMatches = (rule: CommandRule, seg: string): boolean =>
  rule.patterns.some((re) => re.test(seg)) && !(rule.unless?.test(seg) ?? false);

function ruleFor(command: string): CommandRule | null {
  const segments = splitCommand(command.slice(0, MAX_COMMAND_SCAN));
  return COMMAND_RULES.find((rule) => segments.some((seg) => ruleMatches(rule, seg))) ?? null;
}

/** What kind of notable command this is, if any. */
export const commandKind = (command: string): CommandKind | null => ruleFor(command)?.kind ?? null;

/** Short, display-ready server name for a courier's package. */
export const courierLabel = (tool: string): string =>
  truncate(mcpServerName(tool) || 'MCP', COURIER_LABEL_MAX);

const commandOf = (input: unknown): string | null => {
  if (!input || typeof input !== 'object') return null;
  const cmd = (input as Record<string, unknown>).command;
  return typeof cmd === 'string' ? cmd : null;
};

/** The effect a tool event should show, or null. Input is untrusted hook data. */
export function effectFor(phase: ToolPhase, tool: string, input: unknown): RoomEffect | null {
  if (tool.startsWith('mcp__'))
    return phase === 'start' ? { kind: 'courier', label: courierLabel(tool) } : null;
  if (tool !== 'Bash' || phase === 'start') return null;
  const command = commandOf(input);
  const rule = command ? ruleFor(command) : null;
  const kind = rule ? (phase === 'end' ? rule.onEnd : rule.onFail) : null;
  return kind ? { kind, label: null } : null;
}
