/**
 * The office as it runs in the background (started by the hook or a login item), bundled
 * with its dependencies into dist/office.mjs and copied to ~/.claude-room/app/.
 * Usage: node office.mjs [--port <n>]. No questions, no hook setup, no browser.
 * The flag rules live in args.ts (unit-tested); this file only starts the office.
 */
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import pkg from '../../package.json';
import { officeFlags } from './args';
import { usesDefaultFolders } from './autostart';
import { start } from './commands';
import { notifyOncePerDay, todayStamp } from './notify-once';
import { notifiedPath } from './paths';

async function main(): Promise<void> {
  const flags = officeFlags(process.argv.slice(2), process.env);
  await start(flags, pkg.version, { background: true });
  // Once a day, say where the office is; no browser tab opens on its own. A throwaway office
  // (tests, a temp CLAUDE_ROOM_HOME) never shows one.
  if (!usesDefaultFolders(process.env, homedir())) return;
  notifyOncePerDay({
    file: notifiedPath(),
    today: todayStamp(),
    port: flags.port,
    platform: process.platform,
    run: (cmd, args) => void execFileSync(cmd, args, { stdio: 'ignore', timeout: 5_000 }),
  });
}

main().catch((err: Error) => {
  // Output goes to office.log when started in the background.
  console.error(`Claude Room could not start: ${err.message}`);
  process.exitCode = 1;
});
