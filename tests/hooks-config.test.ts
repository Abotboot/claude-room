import { describe, expect, it } from 'vitest';
import {
  addApproveHook,
  addMessageHook,
  addHooks,
  APPROVE_MATCHER,
  APPROVE_TIMEOUT_S,
  buildCommand,
  HOOK_EVENTS,
  hasApproveHook,
  hasHooks,
  hasMessageHook,
  hasOwnMessageHook,
  MESSAGE_EVENT,
  messageHookEntry,
  removeApproveHook,
  removeHooks,
  removeMessageHook,
} from '../src/cli/hooks-config';

const CMD = buildCommand('/home/dev/.claude-room/emit.mjs');

// Shaped like a real settings file that already has other tools' hooks.
const existing = {
  model: 'opus',
  hooks: {
    PreToolUse: [
      { matcher: 'Bash', hooks: [{ type: 'command', command: 'node ~/other/guard.js' }] },
    ],
    Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }],
  },
  permissions: { allow: ['Bash(ls:*)'] },
};

describe('buildCommand', () => {
  it('quotes the path and uses forward slashes', () => {
    expect(buildCommand('C:\\Users\\Dev\\.claude-room\\emit.mjs')).toBe(
      'node "C:/Users/Dev/.claude-room/emit.mjs"',
    );
  });
});

describe('HOOK_EVENTS', () => {
  it('includes TeammateIdle for agent teams', () => {
    expect(HOOK_EVENTS).toContain('TeammateIdle');
    expect(HOOK_EVENTS).toHaveLength(13);
  });
});

describe('addHooks', () => {
  it('adds our hook to every event and keeps existing hooks untouched', () => {
    const before = JSON.stringify(existing);
    const { settings, added } = addHooks(existing, CMD);
    expect(JSON.stringify(existing)).toBe(before); // input not mutated
    expect(added).toEqual([...HOOK_EVENTS]);
    const s = settings as typeof existing & { hooks: Record<string, unknown[]> };
    expect(s.model).toBe('opus');
    expect(s.permissions).toEqual(existing.permissions);
    expect(s.hooks.PreToolUse?.[0]).toEqual(existing.hooks.PreToolUse[0]);
    expect(s.hooks.PreToolUse).toHaveLength(2);
    expect(s.hooks.Stop?.[0]).toEqual(existing.hooks.Stop[0]);
    for (const ev of HOOK_EVENTS) expect(s.hooks[ev]?.length).toBeGreaterThan(0);
  });

  it('uses a catch-all matcher only for tool events', () => {
    const { settings } = addHooks({}, CMD);
    const hooks = (settings as { hooks: Record<string, Array<Record<string, unknown>>> }).hooks;
    expect(hooks.PreToolUse?.[0]?.matcher).toBe('*');
    expect(hooks.Stop?.[0]?.matcher).toBeUndefined();
    expect(hooks.Stop?.[0]?.hooks).toEqual([{ type: 'command', command: CMD, timeout: 5 }]);
  });

  it('is idempotent', () => {
    const once = addHooks(existing, CMD).settings;
    const twice = addHooks(once, CMD);
    expect(twice.added).toEqual([]);
    expect(JSON.stringify(twice.settings)).toBe(JSON.stringify(once));
  });

  it('updates an old command path instead of duplicating', () => {
    const old = addHooks({}, buildCommand('/old/.claude-room/emit.mjs')).settings;
    const { settings } = addHooks(old, CMD);
    const stop = (settings as { hooks: Record<string, unknown[]> }).hooks.Stop;
    expect(stop).toHaveLength(1);
    expect(JSON.stringify(stop)).toContain('/home/dev/.claude-room/emit.mjs');
  });

  it('rejects settings that are not an object', () => {
    expect(() => addHooks([], CMD)).toThrow(/object/);
    expect(() => addHooks({ hooks: 'nope' }, CMD)).toThrow(/hooks/);
  });
});

describe('removeHooks / hasHooks', () => {
  it('removes only our entries and restores the original', () => {
    const installed = addHooks(existing, CMD).settings;
    expect(hasHooks(installed)).toBe(true);
    const { settings, removed } = removeHooks(installed);
    expect(removed).toBe(HOOK_EVENTS.length);
    expect(settings).toEqual(existing);
    expect(hasHooks(settings)).toBe(false);
  });

  it('drops the hooks key if it becomes empty', () => {
    const { settings } = removeHooks(addHooks({ a: 1 }, CMD).settings);
    expect(settings).toEqual({ a: 1 });
  });

  it('recognises our emitter in a custom CLAUDE_ROOM_HOME when given the command', () => {
    const custom = buildCommand('/tmp/isolated-room/emit.mjs');
    const installed = addHooks(existing, custom).settings;
    expect(hasHooks(installed)).toBe(false); // unknown path is not assumed to be ours
    expect(hasHooks(installed, custom)).toBe(true);
    expect(addHooks(installed, custom).added).toEqual([]);
    expect(removeHooks(installed, custom).settings).toEqual(existing);
  });

  it('handles settings without hooks', () => {
    expect(removeHooks({}).removed).toBe(0);
    expect(hasHooks(null)).toBe(false);
  });
});

const APPROVE = buildCommand('/home/dev/.claude-room/permission.mjs');
type Entries = Record<string, Array<{ matcher?: string; hooks: Array<Record<string, unknown>> }>>;
const hooksOf = (s: unknown) => (s as { hooks: Entries }).hooks;

describe('approve-from-screen hook (opt-in)', () => {
  it('is never added by the normal install', () => {
    expect(hasApproveHook(addHooks(existing, CMD).settings)).toBe(false);
  });

  it('adds one PermissionRequest entry with a long enough timeout, next to the emitter', () => {
    const base = addHooks(existing, CMD).settings;
    const before = JSON.stringify(base);
    const { settings, added } = addApproveHook(base, APPROVE);
    expect(JSON.stringify(base)).toBe(before);
    expect(added).toBe(true);
    expect(hasApproveHook(settings)).toBe(true);
    expect(hasHooks(settings)).toBe(true);
    const perm = hooksOf(settings).PermissionRequest ?? [];
    expect(perm).toHaveLength(2);
    expect(perm[1]).toEqual({
      matcher: APPROVE_MATCHER,
      hooks: [{ type: 'command', command: APPROVE, timeout: APPROVE_TIMEOUT_S }],
    });
    expect(APPROVE_TIMEOUT_S).toBeGreaterThan(55);
  });

  it('is idempotent and survives re-running the normal install', () => {
    const once = addApproveHook(addHooks({}, CMD).settings, APPROVE).settings;
    const twice = addApproveHook(once, APPROVE);
    expect(twice.added).toBe(false);
    expect(JSON.stringify(twice.settings)).toBe(JSON.stringify(once));
    const reinstalled = addHooks(once, CMD).settings;
    expect(hasApproveHook(reinstalled)).toBe(true);
    expect(hooksOf(reinstalled).PermissionRequest).toHaveLength(2);
  });

  it('can be removed on its own, or with everything by uninstall', () => {
    const both = addApproveHook(addHooks(existing, CMD).settings, APPROVE).settings;
    const off = removeApproveHook(both);
    expect(off.removed).toBe(1);
    expect(hasApproveHook(off.settings)).toBe(false);
    expect(hasHooks(off.settings)).toBe(true);
    expect(removeHooks(both).settings).toEqual(existing);
    expect(removeApproveHook({}).removed).toBe(0);
  });

  it('removes only our hook objects from an entry the user shares with us', () => {
    const userHook = { type: 'command', command: 'node ~/audit-perms.js' };
    const shared = {
      hooks: {
        PermissionRequest: [
          {
            matcher: '*',
            hooks: [
              { type: 'command', command: APPROVE, timeout: APPROVE_TIMEOUT_S },
              userHook,
              { type: 'command', command: CMD, timeout: 5 },
            ],
          },
        ],
      },
    };
    const off = removeApproveHook(shared);
    expect(off.removed).toBe(1);
    expect(hooksOf(off.settings).PermissionRequest).toEqual([
      { matcher: '*', hooks: [userHook, { type: 'command', command: CMD, timeout: 5 }] },
    ]);
    const all = removeHooks(shared);
    expect(all.removed).toBe(2);
    expect(hooksOf(all.settings).PermissionRequest).toEqual([{ matcher: '*', hooks: [userHook] }]);
  });

  it('keeps the user hooks that share an entry with ours when installing again', () => {
    const userHook = { type: 'command', command: 'node ~/log.js' };
    const shared = {
      hooks: { Stop: [{ hooks: [{ type: 'command', command: CMD, timeout: 1 }, userHook] }] },
    };
    const stop = hooksOf(addHooks(shared, CMD).settings).Stop ?? [];
    expect(stop).toContainEqual({ hooks: [userHook] });
    expect(stop).toContainEqual({ hooks: [{ type: 'command', command: CMD, timeout: 5 }] });
  });

  it('does not silently rewrite an approve entry the user changed', () => {
    const changed = {
      hooks: {
        PermissionRequest: [
          { matcher: 'Bash', hooks: [{ type: 'command', command: APPROVE, timeout: 30 }] },
        ],
      },
    };
    const res = addApproveHook(changed, APPROVE);
    expect(res).toEqual({ settings: changed, added: false, differs: true });
    const replaced = addApproveHook(changed, APPROVE, { replace: true });
    expect(replaced.differs).toBe(false);
    expect(hooksOf(replaced.settings).PermissionRequest).toEqual([
      {
        matcher: APPROVE_MATCHER,
        hooks: [{ type: 'command', command: APPROVE, timeout: APPROVE_TIMEOUT_S }],
      },
    ]);
  });
});

describe('message hook (opt-in)', () => {
  const MSG = buildCommand('/home/dev/.claude-room/message.mjs');

  it("adds a background Stop hook next to ours and the user's, and only once", () => {
    const user = { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] } };
    const { settings } = addHooks(user, CMD);
    const { settings: on, added } = addMessageHook(settings, MSG);
    expect(added).toBe(true);
    const stop = (on.hooks as Record<string, unknown[]>)[MESSAGE_EVENT];
    expect(stop).toHaveLength(3);
    expect(stop?.[2]).toEqual(messageHookEntry(MSG));
    expect(messageHookEntry(MSG).hooks?.[0]).toMatchObject({ async: true, asyncRewake: true });
    expect(hasMessageHook(on, MSG)).toBe(true);
    expect(addMessageHook(on, MSG)).toMatchObject({ added: false, differs: false });
  });

  it('never rewrites an entry the user changed, unless asked to', () => {
    const { settings: on } = addMessageHook({}, MSG);
    const changed = {
      hooks: { Stop: [{ hooks: [{ type: 'command', command: MSG, timeout: 5 }] }] },
    };
    expect(addMessageHook(changed, MSG)).toMatchObject({ added: false, differs: true });
    expect(addMessageHook(changed, MSG, { replace: true }).settings).toEqual(on);
  });

  it('turns the server on only for exactly our installed entry', () => {
    const { settings: on } = addMessageHook({}, MSG);
    expect(hasOwnMessageHook(on, MSG)).toBe(true);
    const lookalike = {
      hooks: {
        Stop: [{ hooks: [{ type: 'command', command: 'echo ~/.claude-room/message.mjs' }] }],
      },
    };
    expect(hasMessageHook(lookalike)).toBe(true);
    expect(hasOwnMessageHook(lookalike, MSG)).toBe(false);
    const notAsync = { hooks: { Stop: [{ hooks: [{ type: 'command', command: MSG }] }] } };
    expect(hasOwnMessageHook(notAsync, MSG)).toBe(false);
  });

  it('removes only the message hook, and uninstall removes it too', () => {
    const { settings } = addHooks({}, CMD);
    const { settings: on } = addMessageHook(settings, MSG);
    const { settings: off, removed } = removeMessageHook(on, MSG);
    expect(removed).toBe(1);
    expect(off).toEqual(settings);
    expect(removeMessageHook(off, MSG).removed).toBe(0);
    expect(removeHooks(on, CMD, undefined, MSG).settings).toEqual({});
  });
});
