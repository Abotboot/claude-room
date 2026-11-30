import pkg from '../../package.json';
import {
  DEFAULT_PORT,
  doctor,
  install,
  setApproveFromScreen,
  setMessages,
  start,
  uninstall,
  type Flags,
} from './commands';
import { officePort, parseArgs } from './args';
import { recordedPort } from './office-port';
import { setGithub } from './github-cmd';
import { setAutostart } from './autostart-cmd';
import { loginItemOn, setStartAtLogin } from './login-item';
import { printStatus, stop } from './status-cmd';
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

Approve from the screen (off by default):
  npx claude-room install --approve-from-screen      Allow / Deny buttons on the boss desk
  npx claude-room install --no-approve-from-screen   Turn them off again

Messages from the screen (off by default):
  npx claude-room install --messages-from-screen     Write to an agent from its conversation
  npx claude-room install --no-messages-from-screen  Turn it off again

GitHub in the office (off by default, uses your gh login):
  npx claude-room install --github                   CI lights and your pull requests
  npx claude-room install --no-github                Turn it off again

Office starts by itself (install asks once):
  npx claude-room install --autostart                Start the office when Claude Code starts
  npx claude-room install --no-autostart             Only when you run npx claude-room
  npx claude-room install --start-at-login           Also start it when you log in (macOS)
  npx claude-room install --no-start-at-login        Turn start at login off again
  npx claude-room status                             Is the office running, and how
  npx claude-room stop                               Stop the background office
`;

/** Only turning something off: leave the rest of the setup alone. */
function onlyTurningOff(f: Flags): boolean {
  const toggles = [f.approve, f.messages, f.github, f.autostart, f.startAtLogin];
  return toggles.includes(false) && !toggles.includes(true);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) return void console.log(HELP);
  if (argv.includes('--version') || argv.includes('-v')) return void console.log(pkg.version);
  const { command, flags } = parseArgs(argv, process.env);
  switch (command) {
    case 'start':
      return start(flags, pkg.version);
    case 'install':
      if (flags.approve === false) await setApproveFromScreen(flags, false);
      if (flags.messages === false) await setMessages(flags, false);
      if (flags.github === false) await setGithub(flags, false);
      // Turning autostart off keeps the app copy while the login item still runs it.
      if (flags.autostart === false) await setAutostart({ ...flags, loginItemOn }, false);
      if (flags.startAtLogin === false) await setStartAtLogin(flags, false);
      if (onlyTurningOff(flags)) return;
      if (!(await install(flags))) return;
      if (flags.approve) await setApproveFromScreen(flags, true);
      if (flags.messages) await setMessages(flags, true);
      if (flags.github) await setGithub(flags, true);
      // The flag is the answer, as with --autostart: no second question.
      if (flags.startAtLogin) await setStartAtLogin({ ...flags, yes: true }, true);
      return;
    case 'status':
      return printStatus(officePort(argv, process.env, recordedPort()));
    case 'stop':
      if (!(await stop(officePort(argv, process.env, recordedPort())))) process.exitCode = 1;
      return;
    case 'uninstall':
      return uninstall(flags);
    case 'doctor':
      return doctor({ ...flags, port: officePort(argv, process.env, recordedPort()) });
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
