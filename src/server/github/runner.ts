/**
 * Runs `gh` and `git` with fixed arguments: execFile, never a shell, short timeouts and small
 * output limits. Tests pass a fake runner instead, so they never touch the real gh or git.
 */
import { execFile } from 'node:child_process';

export type Program = 'gh' | 'git';

/** Resolves with stdout; rejects with a RunError. */
export type CommandRunner = (program: Program, args: readonly string[]) => Promise<string>;

export class RunError extends Error {
  constructor(
    message: string,
    /** True when the program itself is not installed. */
    readonly missing: boolean,
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 8_000;
const MAX_OUTPUT = 64_000;

/** Never ask anything, never page, never take a lock: these run in the background. */
const QUIET_ENV = {
  GH_PROMPT_DISABLED: '1',
  GH_NO_UPDATE_NOTIFIER: '1',
  NO_COLOR: '1',
  GIT_TERMINAL_PROMPT: '0',
  GIT_OPTIONAL_LOCKS: '0',
};

export const execRunner: CommandRunner = (program, args) =>
  new Promise((resolve, reject) => {
    execFile(
      program,
      [...args],
      {
        timeout: TIMEOUT_MS,
        maxBuffer: MAX_OUTPUT,
        windowsHide: true,
        shell: false,
        env: { ...process.env, ...QUIET_ENV },
      },
      (err, stdout) => {
        if (!err) return resolve(String(stdout));
        const missing = (err as NodeJS.ErrnoException).code === 'ENOENT';
        // Only the program name: stderr could hold anything, and is never passed on.
        reject(new RunError(`${program} failed`, missing));
      },
    );
  });
