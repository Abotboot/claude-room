/** Opt-in: send messages to agents from the Claude Room page ("--messages-from-screen"). */
import { rmSync } from 'node:fs';
import { MESSAGE_LISTEN_MS } from '../shared/inbox';
import {
  addMessageHook,
  buildCommand,
  hasMessageHook,
  hasOwnMessageHook,
  removeMessageHook,
} from './hooks-config';
import { globalSettingsPath, messageHookPath, messageLogPath, projectSettingsPath } from './paths';
import { readSettings, writeSettingsWithBackup } from './settings-file';
import { bold, confirm, dim, green, orange } from './ui';

export const ownMessageCommand = () => buildCommand(messageHookPath());

/** True when the global or this project's settings have exactly our message hook. */
export function messagesOn(): boolean {
  return [globalSettingsPath(), projectSettingsPath()].some((p) => {
    try {
      return hasOwnMessageHook(readSettings(p).settings, ownMessageCommand());
    } catch {
      return false;
    }
  });
}

/** Deletes message.mjs once neither the global nor the project settings use it. */
export function removeMessageScriptIfUnused(): void {
  const stillUsed = [globalSettingsPath(), projectSettingsPath()].some((p) => {
    try {
      return hasMessageHook(readSettings(p).settings, ownMessageCommand());
    } catch {
      return true;
    }
  });
  if (!stillUsed) rmSync(messageHookPath(), { force: true });
}

const ON = () => green('✓ Messages from the screen are on.');

export async function setMessagesFromScreen(
  opts: { file: string; yes: boolean; ensureScript: () => string },
  on: boolean,
): Promise<boolean> {
  const { file, yes } = opts;
  const { settings } = readSettings(file);
  if (!on) {
    const { settings: next, removed } = removeMessageHook(settings, ownMessageCommand());
    if (removed === 0) {
      console.log(green('✓ Messages from the screen are already off.'));
      return true;
    }
    const backup = writeSettingsWithBackup(file, next);
    console.log(
      green('✓ Messages from the screen are off.') + (backup ? dim(` Backup: ${backup}`) : ''),
    );
    removeMessageScriptIfUnused();
    return true;
  }
  const command = buildCommand(opts.ensureScript());
  const { settings: next, added, differs } = addMessageHook(settings, command);
  if (!added && !differs) {
    console.log(green('✓ Messages from the screen are already on in ') + file);
    return true;
  }
  if (differs) {
    console.log(orange(`The message hook in ${file} was changed by hand.`));
    if (!(await confirm('Replace your changed entry?', yes))) {
      console.log(orange('Left as it is.'));
      return false;
    }
  } else {
    const hours = MESSAGE_LISTEN_MS / 3_600_000;
    console.log(`\n${bold('Messages from the screen')} lets you write to an agent from the page.`);
    console.log(dim(`  hook:    Stop (runs in the background) → ${command}`));
    console.log(dim('  A busy agent gets your message when it finishes its step;'));
    console.log(dim(`  an idle one wakes up for it (for ${hours} hour after its last step).`));
    console.log(dim('  Only this machine can send, with a secret made fresh at every start.'));
    console.log(dim(`  Every message is logged to ${messageLogPath()}\n`));
    if (!(await confirm('Turn on messages from the screen?', yes))) {
      console.log(orange('Skipped. Messages from the screen stay off.'));
      return false;
    }
  }
  const final = differs ? addMessageHook(settings, command, { replace: true }).settings : next;
  const backup = writeSettingsWithBackup(file, final);
  console.log(ON() + (backup ? dim(` Backup: ${backup}`) : ''));
  console.log(dim('  Restart Claude Room and your Claude sessions to pick it up.'));
  console.log(dim('  Turn it off with: npx claude-room install --no-messages-from-screen'));
  return true;
}
