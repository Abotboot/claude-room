import { describe, expect, it } from 'vitest';
import { toRoomEvent } from '../src/shared/events';
import { projectOf, storedProject } from '../src/shared/project';
import { parseStoredEvent } from '../src/shared/stored-event';
import { hooks } from './fixtures/hooks';

const REAL = '/Users/dev/Documents/claude-room/.claude/worktrees/agent-a21149894f5ad5950';

describe('projectOf', () => {
  const cases: Array<[string, string]> = [
    [REAL, 'claude-room'],
    [`${REAL}/`, 'claude-room'],
    [`${REAL}/src/server`, 'claude-room'],
    ['/code/shop/.worktrees/fix-cart', 'shop'],
    ['/code/shop/.worktrees/fix-cart/web', 'shop'],
    ['C:\\code\\my-app\\.claude\\worktrees\\agent-1', 'my-app'],
    ['/code/shop', 'shop'],
    ['/code/shop/src', 'src'],
    ['/code/shop/.claude/worktrees', 'worktrees'],
    ['/code/shop/.claude', '.claude'],
    ['/code/worktrees/feature', 'feature'],
    ['.claude/worktrees/agent-1', 'agent-1'],
    ['', 'unknown'],
    // A shared worktrees folder in a home, top-level or drive-root folder is not a repo.
    ['/Users/me/.worktrees/shop-fix', 'shop-fix'],
    ['/Users/me/.worktrees/shop/fix-cart', 'fix-cart'],
    ['/Users/me/.claude/worktrees/x', 'x'],
    ['/home/me/.claude/worktrees/x', 'x'],
    ['/root/.worktrees/shop', 'shop'],
    ['C:\\.worktrees\\shop', 'shop'],
    ['C:\\Users\\me\\.worktrees\\shop', 'shop'],
    ['/srv/.worktrees/api', 'api'],
    ['/srv/.worktrees/api-feature/src', 'src'],
    ['/Users/me/code/shop/.worktrees/fix-cart', 'shop'],
    ['/home/me/shop/.claude/worktrees/agent-1', 'shop'],
    ['shop/.worktrees/fix-cart', 'shop'],
  ];
  it.each(cases)('%s -> %s', (cwd, want) => expect(projectOf(cwd)).toBe(want));
});

describe('storedProject', () => {
  it('moves an old worktree event to its repo', () =>
    expect(storedProject('agent-a21149894f5ad5950', REAL)).toBe('claude-room'));
  it('keeps a name that was not the worktree folder', () =>
    expect(storedProject('Project 716', REAL)).toBe('Project 716'));
  it('keeps ordinary projects', () => expect(storedProject('shop', '/code/shop')).toBe('shop'));
  it('keeps events with no folder', () => expect(storedProject('unknown', '')).toBe('unknown'));
  it('keeps old events from a shared worktrees folder in a home folder', () =>
    expect(storedProject('shop-fix-cart', '/Users/me/.worktrees/shop-fix-cart')).toBe(
      'shop-fix-cart',
    ));
});

describe('worktree agents in events', () => {
  it('files a live worktree agent under its repo', () => {
    const e = toRoomEvent({ ...hooks.sessionStart, cwd: REAL }, 1);
    expect(e?.project).toBe('claude-room');
    expect(e?.cwd).toBe(REAL);
  });

  it('fixes worktree events stored with the old name', () => {
    const e = toRoomEvent({ ...hooks.sessionStart, cwd: REAL }, 1);
    const old = { ...e, project: 'agent-a21149894f5ad5950' };
    expect(parseStoredEvent(JSON.parse(JSON.stringify(old)))?.project).toBe('claude-room');
  });
});
