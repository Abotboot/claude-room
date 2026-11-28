import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import {
  agentKey,
  createRoom,
  homeDesk,
  reduce,
  resolveAsk,
  tick,
  LEAVE_MS,
  STALE_MS,
  GONE_MS,
} from '../src/shared/reducer';
import type { RoomState } from '../src/shared/state';
import { hooks, withSession } from './fixtures/hooks';

const ev = (payload: unknown, at = 1_000): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};

const run = (payloads: unknown[], state: RoomState = createRoom()): RoomState =>
  payloads.reduce<RoomState>((s, p, i) => reduce(s, ev(p, 1_000 + i * 10)), state);

const deepFreeze = <T>(o: T): T => {
  if (o && typeof o === 'object') {
    Object.values(o).forEach(deepFreeze);
    Object.freeze(o);
  }
  return o;
};

describe('reduce', () => {
  it("creates an agent on session start at the project's home desk", () => {
    const s = run([hooks.sessionStart]);
    expect(s.agents['sess-1']).toMatchObject({
      id: 'sess-1',
      name: 'shop',
      project: 'shop',
      status: 'idle',
      deskIndex: homeDesk('shop', 6),
      parentId: null,
    });
  });

  it('never mutates the input state', () => {
    const before = deepFreeze(run([hooks.sessionStart]));
    expect(() => reduce(before, ev(hooks.editStart))).not.toThrow();
    expect(before.agents['sess-1']?.status).toBe('idle');
  });

  it('creates the agent lazily if the first event is a tool call', () => {
    const s = run([hooks.editStart]);
    expect(s.agents['sess-1']).toMatchObject({
      status: 'working',
      activity: { kind: 'typing', label: 'Editing auth.service.ts' },
      toolCount: 1,
    });
  });

  it('numbers agents in the same project', () => {
    const s = run([hooks.sessionStart, withSession(hooks.sessionStart, 'sess-2')]);
    expect(s.agents['sess-2']?.name).toBe('shop #2');
    expect(s.agents['sess-2']?.deskIndex).toBe((homeDesk('shop', 6) + 1) % 6);
  });

  it('prompt sets thinking', () => {
    const s = run([hooks.sessionStart, hooks.prompt]);
    expect(s.agents['sess-1']?.activity?.kind).toBe('thinking');
  });

  it('walks to the boss on a permission request and queues in order', () => {
    const s = run([
      hooks.sessionStart,
      withSession(hooks.sessionStart, 'sess-2'),
      hooks.permission,
      withSession(hooks.notifyPermission, 'sess-2'),
    ]);
    expect(s.bossQueue).toEqual(['sess-1', 'sess-2']);
    expect(s.agents['sess-1']).toMatchObject({
      status: 'asking',
      question: 'Can I run: $ npm install left-pad?',
    });
    expect(s.agents['sess-1']?.waitingSince).not.toBeNull();
  });

  it('does not queue the same agent twice and keeps the first question', () => {
    const s = run([hooks.sessionStart, hooks.permission, hooks.notifyPermission]);
    expect(s.bossQueue).toEqual(['sess-1']);
    expect(s.agents['sess-1']?.question).toBe('Can I run: $ npm install left-pad?');
  });

  it('returns to work after the boss answers', () => {
    const s = run([hooks.sessionStart, hooks.permission, hooks.editEnd]);
    expect(s.bossQueue).toEqual([]);
    expect(s.agents['sess-1']).toMatchObject({
      status: 'working',
      question: null,
      waitingSince: null,
    });
  });

  it('leaves the queue on a new prompt, failure or stop', () => {
    for (const next of [hooks.prompt, hooks.bashFail, hooks.stop]) {
      const s = run([hooks.sessionStart, hooks.permission, next]);
      expect(s.bossQueue).toEqual([]);
    }
  });

  it('marks failures as error until the next tool', () => {
    const s1 = run([hooks.sessionStart, hooks.bashFail]);
    expect(s1.agents['sess-1']?.status).toBe('error');
    const s2 = reduce(s1, ev(hooks.editStart, 2_000));
    expect(s2.agents['sess-1']?.status).toBe('working');
  });

  it('stop means done, compact means break, idle prompt keeps done', () => {
    expect(run([hooks.sessionStart, hooks.stop]).agents['sess-1']?.status).toBe('done');
    expect(run([hooks.sessionStart, hooks.compact]).agents['sess-1']?.status).toBe('break');
    expect(run([hooks.sessionStart, hooks.stop, hooks.notifyIdle]).agents['sess-1']).toMatchObject({
      status: 'done',
      activity: { label: 'Ready for the next task' },
    });
  });

  it('subagents join as children with their own desk and leave', () => {
    const s = run([hooks.sessionStart, hooks.subStart, hooks.subTool]);
    const sub = s.agents['sess-1:agent-a1'];
    expect(sub).toMatchObject({
      parentId: 'sess-1',
      name: 'code-reviewer',
      status: 'working',
      activity: { kind: 'reading' },
      deskIndex: (homeDesk('shop', 6) + 1) % 6,
    });
    const after = reduce(s, ev(hooks.subStop, 2_000));
    expect(after.agents['sess-1:agent-a1']?.status).toBe('leaving');
  });

  it('subagent without a type is called helper', () => {
    const s = run([hooks.sessionStart, { ...hooks.subStart, agent_type: undefined }]);
    expect(s.agents['sess-1:agent-a1']?.name).toBe('helper');
  });

  it('session end makes the agent and its subagents leave and frees the queue', () => {
    const s = run([hooks.sessionStart, hooks.subStart, hooks.permission, hooks.sessionEnd]);
    expect(s.agents['sess-1']?.status).toBe('leaving');
    expect(s.agents['sess-1:agent-a1']?.status).toBe('leaving');
    expect(s.bossQueue).toEqual([]);
  });

  it('events for an agent that is leaving are ignored', () => {
    const s = run([hooks.sessionStart, hooks.sessionEnd, hooks.editStart]);
    expect(s.agents['sess-1']?.status).toBe('leaving');
  });

  it('an idle teammate lounges on the sofa until the next prompt', () => {
    const s = run([hooks.editStart, hooks.teammateIdle]);
    expect(s.agents['sess-1']).toMatchObject({
      status: 'lounging',
      activity: { kind: 'resting', label: 'Idle, resting on the sofa' },
    });
    expect(run([hooks.prompt], s).agents['sess-1']?.status).toBe('working');
  });

  it('an idle teammate leaves the boss queue', () => {
    const s = run([hooks.permission, hooks.teammateIdle]);
    expect(s.bossQueue).toEqual([]);
  });

  it('unknown events change nothing', () => {
    const s0 = run([hooks.sessionStart]);
    const s1 = reduce(s0, ev({ ...hooks.stop, hook_event_name: 'FutureHook' }));
    expect(s1).toBe(s0);
  });

  it('gives -1 desk when the office is full', () => {
    const many = Array.from({ length: 3 }, (_, i) => withSession(hooks.sessionStart, `s${i}`));
    const s = run(many, createRoom(2));
    expect(s.agents['s2']?.deskIndex).toBe(-1);
  });

  it('reuses a freed desk', () => {
    let s = run([hooks.sessionStart, withSession(hooks.sessionStart, 'sess-2'), hooks.sessionEnd]);
    s = tick(s, 1_000 + LEAVE_MS + 100);
    s = reduce(s, ev(withSession(hooks.sessionStart, 'sess-3'), 9_000));
    expect(s.agents['sess-3']?.deskIndex).toBe(homeDesk('shop', 6));
  });
});

describe('reduce: monitor detail', () => {
  const grep = {
    ...hooks.editStart,
    tool_name: 'Grep',
    tool_input: { pattern: 'login' },
  };

  it('starts empty and is set by a tool_start that carries detail', () => {
    expect(run([hooks.sessionStart]).agents['sess-1']!.detail).toBeNull();
    const s = run([hooks.sessionStart, hooks.editStart]);
    expect(s.agents['sess-1']!.detail).toMatchObject({ kind: 'edit' });
  });

  it('keeps the last detail when a later tool has none (read, grep, tool_end)', () => {
    const s = run([hooks.sessionStart, hooks.bashStart, grep, hooks.editEnd]);
    expect(s.agents['sess-1']!.detail).toMatchObject({ kind: 'bash', command: 'npm test' });
  });

  it('replaces the detail with the newest one', () => {
    const s = run([hooks.sessionStart, hooks.editStart, hooks.bashStart]);
    expect(s.agents['sess-1']!.detail).toMatchObject({ kind: 'bash' });
  });

  it('sets the detail of a command waiting for the boss', () => {
    const s = run([hooks.sessionStart, hooks.editStart, hooks.permission]);
    expect(s.agents['sess-1']!.status).toBe('asking');
    expect(s.agents['sess-1']!.detail).toMatchObject({
      kind: 'bash',
      command: 'npm install left-pad',
    });
  });
});

describe('tick', () => {
  it('removes agents that finished leaving', () => {
    const s = run([hooks.sessionStart, hooks.sessionEnd]);
    expect(tick(s, 1_010 + LEAVE_MS - 1).agents['sess-1']).toBeDefined();
    expect(tick(s, 1_010 + LEAVE_MS + 1).agents['sess-1']).toBeUndefined();
  });

  it('marks quiet agents idle, then removes them', () => {
    const s = run([hooks.sessionStart, hooks.editStart]);
    expect(tick(s, 1_010 + STALE_MS + 1).agents['sess-1']?.status).toBe('idle');
    expect(tick(s, 1_010 + GONE_MS + 1).agents['sess-1']).toBeUndefined();
  });

  it('keeps agents waiting for the boss even when quiet', () => {
    const s = run([hooks.sessionStart, hooks.permission]);
    expect(tick(s, 1_010 + STALE_MS + 1).agents['sess-1']?.status).toBe('asking');
  });

  it('returns the same object when nothing changes', () => {
    const s = run([hooks.sessionStart]);
    expect(tick(s, 1_001)).toBe(s);
  });
});

describe('resolveAsk (answered from the screen)', () => {
  it('sends an allowed agent back to work on the tool it asked for', () => {
    const before = deepFreeze(run([hooks.sessionStart, hooks.bashStart, hooks.permission]));
    const s = resolveAsk(before, 'sess-1', 'allow', 5_000);
    expect(s.bossQueue).toEqual([]);
    expect(s.agents['sess-1']).toMatchObject({
      status: 'working',
      question: null,
      waitingSince: null,
      updatedAt: 5_000,
    });
    expect(s.agents['sess-1']?.activity?.label).toBe(before.agents['sess-1']?.activity?.label);
  });

  it('sends a denied agent back to thinking', () => {
    const s = resolveAsk(run([hooks.sessionStart, hooks.permission]), 'sess-1', 'deny', 5_000);
    expect(s.bossQueue).toEqual([]);
    expect(s.agents['sess-1']?.activity?.kind).toBe('thinking');
  });

  it('ignores agents that are not asking', () => {
    const before = run([hooks.sessionStart]);
    expect(resolveAsk(before, 'sess-1', 'allow', 5_000)).toBe(before);
    expect(resolveAsk(before, 'nobody', 'allow', 5_000)).toBe(before);
  });
});

describe('agentKey', () => {
  it('keys subagents by session and agent id', () => {
    expect(agentKey(ev(hooks.permission))).toBe('sess-1');
    expect(agentKey({ ...ev(hooks.permission), agentId: 'x' })).toBe('sess-1:x');
  });
});
