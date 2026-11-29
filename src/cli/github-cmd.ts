/**
 * Opt-in: GitHub in the office ("--github"). The choice is saved in the room's own folder
 * (CLAUDE_ROOM_HOME/github.json), never in Claude's settings, and only this command changes it:
 * the page and the network cannot turn it on.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import { githubSettingPath } from './paths';
import { bold, confirm, dim, green, orange } from './ui';

const SettingSchema = z.object({ version: z.literal(1), enabled: z.boolean() });

/** True only when the user turned it on; a missing, broken or odd file means off. */
export function githubOn(file = githubSettingPath()): boolean {
  try {
    const parsed = SettingSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
    return parsed.success && parsed.data.enabled;
  } catch {
    return false;
  }
}

function save(on: boolean, file = githubSettingPath()): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ version: 1, enabled: on })}\n`, { mode: 0o600 });
  renameSync(tmp, file);
}

/** What turning it on means, said before asking. */
function explain(): void {
  console.log(`\n${bold('GitHub in the office')} shows your pull requests and their checks.`);
  console.log(dim('  It uses your existing GitHub CLI login (gh). Install gh and run'));
  console.log(dim('  "gh auth login" first. The token stays in memory, never on disk.'));
  console.log(dim('  Every 3 minutes while the office page is open, it asks api.github.com for:'));
  console.log(dim('    · open pull requests in the repos your agents work in, with their checks'));
  console.log(dim('    · pull requests waiting for your review'));
  console.log(dim('    · how many notifications are unread, and the latest few titles'));
  console.log(dim('  This is the only time Claude Room talks to anything but your own computer.'));
  console.log(dim('  Phones never get it, and privacy mode hides the details.\n'));
}

export async function setGithub(opts: { yes: boolean }, on: boolean): Promise<boolean> {
  if (!on) {
    if (!githubOn()) {
      console.log(green('✓ GitHub in the office is already off.'));
      return true;
    }
    save(false);
    console.log(green('✓ GitHub in the office is off.'));
    console.log(dim('  Restart Claude Room to stop asking GitHub.'));
    return true;
  }
  if (githubOn()) {
    console.log(green('✓ GitHub in the office is already on.'));
    return true;
  }
  explain();
  if (!(await confirm('Turn on GitHub in the office?', opts.yes))) {
    console.log(orange('Skipped. GitHub in the office stays off.'));
    return false;
  }
  save(true);
  console.log(green('✓ GitHub in the office is on.'));
  console.log(dim('  Restart Claude Room to pick it up.'));
  console.log(dim('  Turn it off with: npx claude-room install --no-github'));
  return true;
}
