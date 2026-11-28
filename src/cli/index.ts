import pkg from '../../package.json';
import { DEFAULT_PORT, doctor, install, start, uninstall, type Flags } from './commands';
import { red } from './ui';

const HELP = `
claude-room ${pkg.version}: watch your Claude Code agents work in a tiny pixel office

Usage:
  npx claude-room              Start the office (installs hooks on first run)
  npx claude-room install      Add the hooks to ~/.claude/settings.json (backup first)
  npx claude-room uninstall    Remove only Claude Room's hooks
  npx claude-room doctor       Check that everything is set up
  npx claude-room emit         Send one hook event from stdin (used by hooks)

Options:
  --yes, -y      Don't ask before changing settings
  --project      Use ./.claude/settings.local.json instead of the global settings
  --no-open      Don't open the browser
  --port <n>     Port (default ${DEFAULT_PORT}; hooks read CLAUDE_ROOM_PORT)
  --lan          Phone view on the same Wi-Fi: prints a one-time link and QR code.
                 Phones are read-only and always private. Off by default.
`;

function parse(argv: string[]): { command: string; flags: Flags } {
  const portIdx = argv.indexOf('--port');
  const port =
    portIdx >= 0 ? Number(argv[portIdx + 1]) : Number(process.env.CLAUDE_ROOM_PORT) || DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('--port must be 1-65535');
  const positional = argv.filter((a, i) => !a.startsWith('-') && argv[i - 1] !== '--port');
  return {
    command: positional[0] ?? 'start',
    flags: {
      yes: argv.includes('--yes') || argv.includes('-y'),
      project: argv.includes('--project'),
      open: !argv.includes('--no-open'),
      port,
      lan: argv.includes('--lan'),
    },
  };
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) return void console.log(HELP);
  if (argv.includes('--version') || argv.includes('-v')) return void console.log(pkg.version);
  const { command, flags } = parse(argv);
  switch (command) {
    case 'start':
      return start(flags, pkg.version);
    case 'install':
      return void (await install(flags));
    case 'uninstall':
      return uninstall(flags);
    case 'doctor':
      return doctor(flags);
    case 'emit':
      await import(new URL('./emit.mjs', import.meta.url).href);
      return;
    default:
      console.log(HELP);
      process.exitCode = 1;
  }
}

main().catch((err: Error) => {
  console.error(red(`✗ ${err.message}`));
  process.exitCode = 1;
});
