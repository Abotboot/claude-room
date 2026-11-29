/**
 * The office as it runs in the background (started by the hook or a login item), bundled
 * with its dependencies into dist/office.mjs and copied to ~/.claude-room/app/.
 * Usage: node office.mjs [--port <n>]. No questions, no hook setup, no browser.
 * The flag rules live in args.ts (unit-tested); this file only starts the office.
 */
import pkg from '../../package.json';
import { officeFlags } from './args';
import { start } from './commands';

async function main(): Promise<void> {
  await start(officeFlags(process.argv.slice(2), process.env), pkg.version, { background: true });
}

main().catch((err: Error) => {
  // Output goes to office.log when started in the background.
  console.error(`Claude Room could not start: ${err.message}`);
  process.exitCode = 1;
});
