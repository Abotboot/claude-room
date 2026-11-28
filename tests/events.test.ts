import { describe, expect, it } from 'vitest';
import { toRoomEvent, transcriptRef } from '../src/shared/events';
import { hooks } from './fixtures/hooks';

const NOW = 1_000;

describe('toRoomEvent', () => {
  it('rejects payloads without a session id', () => {
    expect(toRoomEvent({ hook_event_name: 'Stop' }, NOW)).toBeNull();
    expect(toRoomEvent(null, NOW)).toBeNull();
    expect(toRoomEvent('garbage', NOW)).toBeNull();
  });

  it('maps session start with project name from cwd', () => {
    expect(toRoomEvent(hooks.sessionStart, NOW)).toMatchObject({
      kind: 'session_start',
      sessionId: 'sess-1',
      agentId: null,
      project: 'shop',
      at: NOW,
    });
  });

  it('maps Windows cwd to a project name', () => {
    const ev = toRoomEvent({ ...hooks.sessionStart, cwd: 'C:\\Users\\dev\\my-app' }, NOW);
    expect(ev?.project).toBe('my-app');
  });

  it('maps tool start with activity', () => {
    expect(toRoomEvent(hooks.editStart, NOW)).toMatchObject({
      kind: 'tool_start',
      activity: { kind: 'typing', label: 'Editing auth.service.ts', tool: 'Edit' },
    });
  });

  it('maps tool end and tool failure', () => {
    expect(toRoomEvent(hooks.editEnd, NOW)?.kind).toBe('tool_end');
    expect(toRoomEvent(hooks.bashFail, NOW)?.kind).toBe('tool_fail');
  });

  it('maps permission requests to needs_boss with a question', () => {
    expect(toRoomEvent(hooks.permission, NOW)).toMatchObject({
      kind: 'needs_boss',
      message: 'Can I run: $ npm install left-pad?',
    });
  });

  it('maps permission notifications to needs_boss', () => {
    expect(toRoomEvent(hooks.notifyPermission, NOW)).toMatchObject({
      kind: 'needs_boss',
      message: 'Claude needs your permission to use Bash',
    });
  });

  it('infers notification type from the message when the type is missing', () => {
    expect(toRoomEvent(hooks.notifyIdle, NOW)?.kind).toBe('idle_prompt');
    const perm = { ...hooks.notifyPermission, notification_type: undefined };
    expect(toRoomEvent(perm, NOW)?.kind).toBe('needs_boss');
    expect(toRoomEvent({ ...hooks.notifyIdle, message: 'Auth ok' }, NOW)?.kind).toBe('unknown');
  });

  it('maps elicitation dialogs to needs_boss', () => {
    const ev = toRoomEvent({ ...hooks.notifyIdle, notification_type: 'elicitation_dialog' }, NOW);
    expect(ev?.kind).toBe('needs_boss');
  });

  it('maps subagent lifecycle and attributes subagent tools', () => {
    expect(toRoomEvent(hooks.subStart, NOW)).toMatchObject({
      kind: 'subagent_start',
      agentId: 'agent-a1',
      agentType: 'code-reviewer',
    });
    expect(toRoomEvent(hooks.subTool, NOW)).toMatchObject({
      kind: 'tool_start',
      agentId: 'agent-a1',
    });
    expect(toRoomEvent(hooks.subStop, NOW)?.kind).toBe('subagent_stop');
  });

  it('maps the rest', () => {
    expect(toRoomEvent(hooks.prompt, NOW)?.kind).toBe('prompt');
    expect(toRoomEvent(hooks.stop, NOW)?.kind).toBe('stop');
    expect(toRoomEvent(hooks.compact, NOW)?.kind).toBe('compact');
    expect(toRoomEvent(hooks.sessionEnd, NOW)?.kind).toBe('session_end');
    expect(toRoomEvent({ ...hooks.stop, hook_event_name: 'FutureHook' }, NOW)?.kind).toBe(
      'unknown',
    );
  });

  it('maps TeammateIdle and names the teammate', () => {
    expect(toRoomEvent(hooks.teammateIdle, NOW)).toMatchObject({
      kind: 'teammate_idle',
      hook: 'TeammateIdle',
      message: 'researcher is idle',
    });
    const anon = { ...hooks.teammateIdle, teammate_name: undefined };
    expect(toRoomEvent(anon, NOW)?.message).toBe('Teammate is idle');
  });

  it('rejects an oversized teammate name', () => {
    expect(toRoomEvent({ ...hooks.teammateIdle, teammate_name: 'x'.repeat(201) }, NOW)).toBeNull();
  });

  it('reads the note recipient of SendMessage and Task', () => {
    expect(toRoomEvent(hooks.sendMessage, NOW)?.recipient).toBe('researcher');
    expect(toRoomEvent(hooks.taskStart, NOW)?.recipient).toBe('code-reviewer');
    const agentTool = { ...hooks.taskStart, tool_name: 'Agent', tool_input: { prompt: 'x' } };
    expect(toRoomEvent(agentTool, NOW)?.recipient).toBe('helper');
    const to = { ...hooks.sendMessage, tool_input: { to: 'tester' } };
    expect(toRoomEvent(to, NOW)?.recipient).toBe('tester');
    const broadcast = { ...hooks.sendMessage, tool_input: { type: 'broadcast' } };
    expect(toRoomEvent(broadcast, NOW)?.recipient).toBe('*');
  });

  it('has no recipient for other tools or after the tool ran', () => {
    expect(toRoomEvent(hooks.editStart, NOW)?.recipient).toBeNull();
    expect(
      toRoomEvent({ ...hooks.sendMessage, hook_event_name: 'PostToolUse' }, NOW)?.recipient,
    ).toBeNull();
    const long = { ...hooks.sendMessage, tool_input: { recipient: 'r'.repeat(500) } };
    expect(toRoomEvent(long, NOW)?.recipient?.length).toBeLessThanOrEqual(40);
  });

  it('defaults a missing cwd', () => {
    const ev = toRoomEvent({ session_id: 's', hook_event_name: 'Stop' }, NOW);
    expect(ev?.project).toBe('unknown');
  });
});

describe('transcriptRef', () => {
  it('returns session id and transcript path', () => {
    expect(transcriptRef(hooks.sessionStart)).toEqual({
      sessionId: 'sess-1',
      path: '/home/dev/.claude/projects/-home-dev-shop/sess-1.jsonl',
    });
  });

  it('returns null without a path or for invalid payloads', () => {
    const { transcript_path: _drop, ...noPath } = hooks.sessionStart;
    expect(transcriptRef(noPath)).toBeNull();
    expect(transcriptRef({ ...hooks.sessionStart, transcript_path: '' })).toBeNull();
    expect(transcriptRef(null)).toBeNull();
    expect(transcriptRef({ transcript_path: '/x.jsonl' })).toBeNull();
  });
});
