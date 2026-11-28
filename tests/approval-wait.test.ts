import { describe, expect, it } from 'vitest';
import { approvalWaitMs, MIN_APPROVAL_WAIT_MS } from '../src/cli/approval-wait';
import { APPROVAL_WAIT_MS } from '../src/shared/hook-output';

describe('approvalWaitMs (CLAUDE_ROOM_APPROVAL_WAIT_MS)', () => {
  it('defaults to the full wait', () => {
    expect(approvalWaitMs(undefined)).toBe(APPROVAL_WAIT_MS);
    expect(approvalWaitMs('')).toBe(APPROVAL_WAIT_MS);
    expect(approvalWaitMs('soon')).toBe(APPROVAL_WAIT_MS);
  });

  it('can only make the wait shorter, never longer than the hook waits', () => {
    expect(approvalWaitMs('3000')).toBe(3_000);
    expect(approvalWaitMs('999999')).toBe(APPROVAL_WAIT_MS);
    expect(approvalWaitMs('1')).toBe(MIN_APPROVAL_WAIT_MS);
    expect(approvalWaitMs('-5')).toBe(MIN_APPROVAL_WAIT_MS);
  });
});
