import { describe, expect, it } from 'vitest';
import {
  approvalDetail,
  approvalFor,
  auditLine,
  DecisionSchema,
  hookDecisionOutput,
  MAX_DETAIL,
  type PendingApproval,
} from '../src/shared/approvals';

describe('approvalDetail', () => {
  it('shows the full Bash command', () => {
    const cmd = `rm -rf build && ${'x'.repeat(300)}`;
    expect(approvalDetail('Bash', { command: cmd })).toBe(cmd);
  });

  it('shows the full file path for file tools', () => {
    for (const tool of ['Edit', 'Write', 'Read', 'MultiEdit', 'NotebookEdit']) {
      expect(approvalDetail(tool, { file_path: '/a/b/c.ts', content: 'x' })).toBe('/a/b/c.ts');
    }
    expect(approvalDetail('NotebookEdit', { notebook_path: '/n.ipynb' })).toBe('/n.ipynb');
  });

  it('shows the url or query for web tools', () => {
    expect(approvalDetail('WebFetch', { url: 'https://x.dev', prompt: 'p' })).toBe('https://x.dev');
    expect(approvalDetail('WebSearch', { query: 'pixi v8' })).toBe('pixi v8');
  });

  it('falls back to JSON for other tools and caps the size', () => {
    expect(approvalDetail('mcp__x__y', { a: 1 })).toBe('{"a":1}');
    expect(approvalDetail('Bash', { command: 'y'.repeat(MAX_DETAIL + 50) })).toHaveLength(
      MAX_DETAIL + 1,
    );
    expect(approvalDetail('Bash', undefined)).toBe('Bash');
    expect(approvalDetail('Bash', { command: 42 })).toBe('{"command":42}');
  });

  it('never throws on inputs JSON cannot encode', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(approvalDetail('Odd', cyclic)).toBe('Odd');
  });
});

describe('DecisionSchema', () => {
  const id = 'a'.repeat(32);
  it('accepts allow and deny for a well-formed id', () => {
    expect(DecisionSchema.safeParse({ id, decision: 'allow' }).success).toBe(true);
    expect(DecisionSchema.safeParse({ id, decision: 'deny' }).success).toBe(true);
  });
  it('rejects anything else', () => {
    for (const bad of [
      { id, decision: 'yes' },
      { id: 'short', decision: 'allow' },
      { id: 'Z'.repeat(32), decision: 'allow' },
      { id, decision: 'allow', extra: 1 },
      null,
      'allow',
    ]) {
      expect(DecisionSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe('hookDecisionOutput', () => {
  it('builds the PermissionRequest allow output', () => {
    expect(hookDecisionOutput('allow')).toEqual({
      hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } },
    });
  });
  it('builds the deny output with a message for Claude', () => {
    const out = hookDecisionOutput('deny');
    expect(out.hookSpecificOutput.decision.behavior).toBe('deny');
    expect(out.hookSpecificOutput.decision.message).toMatch(/denied/i);
  });
});

describe('auditLine', () => {
  it('is one JSON line with the decision and what was approved', () => {
    const line = auditLine({
      at: Date.UTC(2026, 0, 2, 3, 4, 5),
      id: 'a'.repeat(32),
      decision: 'deny',
      agentId: 'sess-1',
      tool: 'Bash',
      detail: 'rm -rf /\nwhoami',
    });
    expect(line.endsWith('\n')).toBe(true);
    expect(line.trim().split('\n')).toHaveLength(1);
    expect(JSON.parse(line)).toEqual({
      time: '2026-01-02T03:04:05.000Z',
      id: 'a'.repeat(32),
      decision: 'deny',
      agent: 'sess-1',
      tool: 'Bash',
      detail: 'rm -rf /\nwhoami',
      via: 'screen',
    });
  });
});

describe('approvalFor', () => {
  const list: PendingApproval[] = [
    { id: '1', agentId: 'a', tool: 'Bash', detail: 'ls', createdAt: 1 },
    { id: '2', agentId: 'b', tool: 'Bash', detail: 'pwd', createdAt: 2 },
  ];
  it('finds the pending approval for an agent', () => {
    expect(approvalFor(list, 'b')?.id).toBe('2');
    expect(approvalFor(list, 'c')).toBeNull();
  });
});
