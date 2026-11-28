import { describe, expect, it } from 'vitest';
import { toRoomEvent } from '../src/shared/events';
import { createRoom, reduce } from '../src/shared/reducer';
import type { RoomState } from '../src/shared/state';
import { LAYOUT } from '../web/src/scene/layout';
import { assignTargets } from '../web/src/scene/targets';
import { hooks } from './fixtures/hooks';

const run = (payloads: unknown[], state: RoomState = createRoom()): RoomState =>
  payloads.reduce<RoomState>((s, p, i) => reduce(s, toRoomEvent(p, 1000 + i)!), state);

describe('plan mode', () => {
  it('a prompt in plan mode means planning, not thinking', () => {
    const e = toRoomEvent({ ...hooks.prompt, permission_mode: 'plan' }, 1);
    expect(e?.activity).toEqual({ kind: 'planning', label: 'Planning…' });
    expect(toRoomEvent(hooks.prompt, 1)?.activity).toBeNull();
  });

  it('a plan-mode prompt sends the agent to the whiteboard', () => {
    const s = run([hooks.sessionStart, { ...hooks.prompt, permission_mode: 'plan' }]);
    expect(s.agents['sess-1']?.activity?.kind).toBe('planning');
    const t = assignTargets(s, LAYOUT).get('sess-1');
    expect(t?.pose).toBe('plan');
    expect(LAYOUT.spots.whiteboard).toContainEqual(t?.point);
  });

  it('a normal prompt still means thinking', () => {
    const s = run([hooks.sessionStart, hooks.prompt]);
    expect(s.agents['sess-1']?.activity?.kind).toBe('thinking');
  });

  it('EnterPlanMode sends the agent to the whiteboard', () => {
    const s = run([
      hooks.sessionStart,
      { ...hooks.editStart, tool_name: 'EnterPlanMode', tool_input: {} },
    ]);
    expect(assignTargets(s, LAYOUT).get('sess-1')?.pose).toBe('plan');
  });

  it('rejects an oversized permission_mode', () => {
    expect(toRoomEvent({ ...hooks.prompt, permission_mode: 'x'.repeat(500) }, 1)).toBeNull();
  });
});
