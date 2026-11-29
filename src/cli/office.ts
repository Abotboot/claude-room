/**
 * The office as it runs in the background (started by the hook or a login item), bundled
 * with its dependencies into dist/office.mjs and copied to ~/.claude-room/app/.
 * Usage: node office.mjs [--port <n>]. No questions, no hook setup, no browser.
 */
import pkg from '../../package.json';
import { DEFAULT_PORT, start, type Flags } from './commands';

/** --port, then CLAUDE_ROOM_PORT, then the default. Throws on a port out of range. */
export function officePort(argv: readonly string[], env: NodeJS.ProcessEnv): number {
  const idx = argv.indexOf('--port');
  const port = idx >= 0 ? Number(argv[idx + 1]) : Number(env.CLAUDE_ROOM_PORT) || DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('--port must be 1-65535');
  return port;
}

export function officeFlags(port: number): Flags {
  return {
    yes: true,
    project: false,
    open: false,
    port,
    lan: false,
    approve: null,
    messages: null,
    github: null,
  };
}

async function main(): Promise<void> {
  const port = officePort(process.argv.slice(2), process.env);
  await start(officeFlags(port), pkg.version, { background: true });
}

main().catch((err: Error) => {
  // Output goes to office.log when started in the background.
  console.error(`Claude Room could not start: ${err.message}`);
  process.exitCode = 1;
});
