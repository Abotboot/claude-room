/**
 * Which GitHub repositories the agents work in: for each agent folder, the `origin` remote
 * (github.com only) and the branch checked out. Folders come from the room state and are
 * checked before git ever sees them.
 */
import { statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { BRANCH, MAX_CWD, MAX_DESKS } from '../../shared/github';
import { parseGithubRemote, slug } from '../../shared/github-remote';
import type { CommandRunner } from './runner';

/** At most this many repositories are asked about per poll. */
export const MAX_REPOS = 8;

export interface WorkFolder {
  readonly cwd: string;
  /** "owner/repo", already checked. */
  readonly repo: string;
  /** The checked-out branch, or null (detached HEAD, odd name). */
  readonly branch: string | null;
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

/** An absolute, existing folder with no control characters, or false. */
export function usableCwd(cwd: string): boolean {
  if (!cwd || cwd.length > MAX_CWD || CONTROL.test(cwd) || !isAbsolute(cwd)) return false;
  if (cwd.startsWith('-')) return false;
  try {
    return statSync(cwd).isDirectory();
  } catch {
    return false;
  }
}

/** `git -C <cwd> …` with settings that never run repo hooks or helpers for these reads. */
const git = (run: CommandRunner, cwd: string, ...args: string[]) =>
  run('git', ['-C', cwd, '-c', 'core.fsmonitor=false', ...args]);

async function folderOf(run: CommandRunner, cwd: string): Promise<WorkFolder | null> {
  let remote: string;
  try {
    remote = await git(run, cwd, 'remote', 'get-url', 'origin');
  } catch {
    return null; // not a git folder, or no origin
  }
  const ref = parseGithubRemote(remote);
  if (!ref) return null;
  const name = await git(run, cwd, 'rev-parse', '--abbrev-ref', 'HEAD').then(
    (out) => out.trim(),
    () => '',
  );
  return { cwd, repo: slug(ref), branch: BRANCH.test(name) ? name : null };
}

/** The GitHub folders among these, one git lookup per folder, bounded. */
export async function resolveFolders(
  run: CommandRunner,
  cwds: readonly string[],
  usable: (cwd: string) => boolean = usableCwd,
): Promise<WorkFolder[]> {
  const unique = [...new Set(cwds)].filter(usable).slice(0, MAX_DESKS);
  const found = await Promise.all(unique.map((cwd) => folderOf(run, cwd)));
  const repos = new Set<string>();
  return found.filter((f): f is WorkFolder => {
    if (!f) return false;
    if (!repos.has(f.repo) && repos.size >= MAX_REPOS) return false;
    repos.add(f.repo);
    return true;
  });
}
