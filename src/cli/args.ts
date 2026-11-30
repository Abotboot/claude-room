/**
 * Command-line parsing shared by the terminal CLI (index.ts) and the background office
 * (office.ts), so both read --port and CLAUDE_ROOM_PORT by the same rules.
 */
import { DEFAULT_PORT } from '../server/server';
import type { Flags } from './commands';

/**
 * --port wins, then CLAUDE_ROOM_PORT, then the default. A CLAUDE_ROOM_PORT that is not a
 * number (or is 0) falls back to the default, as the hooks do (see emit.ts), so the office
 * and the hooks always agree. Throws when the chosen port is out of range.
 */
export function parsePort(argv: readonly string[], env: NodeJS.ProcessEnv): number {
  const idx = argv.indexOf('--port');
  const port = idx >= 0 ? Number(argv[idx + 1]) : Number(env.CLAUDE_ROOM_PORT) || DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('--port must be 1-65535');
  return port;
}

/**
 * The office `status`, `stop` and `doctor` look at: --port wins, then the port the office for
 * this home recorded (see office-port.ts), then CLAUDE_ROOM_PORT, then the default.
 */
export function officePort(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  recorded: number | null,
): number {
  if (argv.includes('--port') || recorded === null) return parsePort(argv, env);
  return recorded;
}

/** A --flag / --no-flag pair: true, false, or null when neither is given. */
const toggle = (argv: readonly string[], on: string): boolean | null =>
  argv.includes(`--no-${on}`) ? false : argv.includes(`--${on}`) ? true : null;

export function parseArgs(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
): { command: string; flags: Flags } {
  const port = parsePort(argv, env);
  const positional = argv.filter((a, i) => !a.startsWith('-') && argv[i - 1] !== '--port');
  return {
    command: positional[0] ?? 'start',
    flags: {
      yes: argv.includes('--yes') || argv.includes('-y'),
      project: argv.includes('--project'),
      open: !argv.includes('--no-open'),
      port,
      lan: argv.includes('--lan'),
      approve: toggle(argv, 'approve-from-screen'),
      messages: toggle(argv, 'messages-from-screen'),
      github: toggle(argv, 'github'),
      autostart: toggle(argv, 'autostart'),
      startAtLogin: toggle(argv, 'start-at-login'),
    },
  };
}

/**
 * The background office: the CLI defaults, with only --port read from its arguments.
 * It never asks questions and never opens a browser.
 */
export function officeFlags(argv: readonly string[], env: NodeJS.ProcessEnv): Flags {
  const port = parsePort(argv, env);
  return { ...parseArgs([], env).flags, port, yes: true, open: false };
}
