import { describe, expect, it } from 'vitest';
import { toRoomEvent } from '../src/shared/events';
import { toLogEntry } from '../src/shared/log';
import { createRoom, reduce } from '../src/shared/reducer';
import { hooks } from './fixtures/hooks';

const entry = (payload: unknown) => {
  const e = toRoomEvent(payload, 5)!;
  return toLogEntry(e, reduce(createRoom(), e));
};

describe('toLogEntry', () => {
  it.each([
    [hooks.sessionStart, 'Arrived at the office'],
    [hooks.sessionEnd, 'Went home'],
    [hooks.prompt, 'Got a new task from the boss'],
    [hooks.editStart, 'Editing auth.service.ts'],
    [hooks.bashFail, 'Failed: $ npm test'],
    [hooks.permission, 'Can I run: $ npm install left-pad?'],
    [hooks.notifyIdle, 'Waiting for the next task'],
    [hooks.subStart, 'Helper code-reviewer joined'],
    [hooks.subStop, 'Helper finished and left'],
    [hooks.stop, 'Finished the task'],
    [hooks.compact, 'Compacting memory'],
    [hooks.teammateIdle, 'Idle, resting on the sofa'],
    [hooks.sendMessage, 'Note to researcher'],
  ])('%#', (payload, text) => {
    expect(entry(payload)?.text).toBe(text);
  });

  it('skips noisy events', () => {
    expect(entry(hooks.editEnd)).toBeNull();
  });

  it('names the agent and links subagents', () => {
    expect(entry(hooks.editStart)).toMatchObject({ agentId: 'sess-1', agentName: 'shop', at: 5 });
    expect(entry(hooks.subTool)?.agentId).toBe('sess-1:agent-a1');
  });

  it('falls back for missing details', () => {
    expect(entry({ ...hooks.bashFail, tool_name: undefined })?.text).toBe('Failed: a step');
    expect(entry({ ...hooks.subStart, agent_type: undefined })?.text).toBe('Helper joined');
  });
});
