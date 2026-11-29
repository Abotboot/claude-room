import { baseName } from './labels';

/**
 * Folders that hold git worktrees inside a repo: `<repo>/.claude/worktrees/<name>`
 * (Claude Code's own worktrees for isolated and workflow agents) and the common
 * `<repo>/.worktrees/<name>` layout. Matched on the path string only: no disk reads,
 * since this runs for every hook event.
 */
const WORKTREE_DIRS: readonly (readonly string[])[] = [['.claude', 'worktrees'], ['.worktrees']];

const startsAt = (parts: readonly string[], at: number, dir: readonly string[]): boolean =>
  dir.every((p, k) => parts[at + k] === p);

const DRIVE = /^[A-Za-z]:$/;
const HOME_ROOTS: readonly string[] = ['Users', 'home'];

/** Where the folders below the filesystem root start: after `C:` on Windows. */
const rootOffset = (cwd: string, parts: readonly string[]): number =>
  DRIVE.test(parts[0] ?? '') ? 1 : /^[\\/]/.test(cwd) ? 0 : -1;

/**
 * Whether the folder at `at` could be a repo holding worktrees. A drive root, a
 * top-level folder (`/srv`) or a home folder (`/Users/me`, `C:\Users\me`) is not:
 * people keep one shared `~/.worktrees` there for many repos.
 */
function canBeRepo(parts: readonly string[], at: number, offset: number): boolean {
  if (DRIVE.test(parts[at] ?? '')) return false;
  if (offset < 0) return true;
  if (at <= offset) return false;
  return !(at === offset + 1 && HOME_ROOTS.includes(parts[offset] ?? ''));
}

/** Index of the repo folder when `parts` runs through a worktree folder, else -1. */
function repoIndex(cwd: string, parts: readonly string[]): number {
  const offset = rootOffset(cwd, parts);
  for (let i = 1; i < parts.length; i++) {
    const dir = WORKTREE_DIRS.find((d) => startsAt(parts, i, d));
    // The worktree's own name must follow, or this is just the worktrees folder.
    if (dir && parts.length > i + dir.length) return canBeRepo(parts, i - 1, offset) ? i - 1 : -1;
  }
  return -1;
}

/**
 * The project a working folder belongs to: its folder name, except that a folder
 * inside a repo's worktree (`/code/shop/.claude/worktrees/agent-1/src`) counts as
 * that repo (`shop`), so worktree agents share their repo's room, colour and stats.
 */
export function projectOf(cwd: string): string {
  if (!cwd) return 'unknown';
  const parts = cwd.split(/[\\/]/).filter(Boolean);
  const at = repoIndex(cwd, parts);
  return at >= 0 ? (parts[at] ?? baseName(cwd)) : baseName(cwd);
}

/**
 * Fixes the project of an event stored before worktrees were understood: those
 * were filed under the worktree's own folder name. Any other stored name is kept.
 */
export const storedProject = (project: string, cwd: string): string =>
  cwd && project === baseName(cwd) ? projectOf(cwd) : project;
