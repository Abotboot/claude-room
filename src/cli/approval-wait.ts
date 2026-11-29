import { APPROVAL_WAIT_MS } from '../shared/hook-output';

export const MIN_APPROVAL_WAIT_MS = 1_000;

/**
 * How long a screen approval waits (CLAUDE_ROOM_APPROVAL_WAIT_MS, used by the e2e tests).
 * It can only shorten the wait: a longer one would outlast the hook's own timeout.
 */
export function approvalWaitMs(raw: string | undefined): number {
  const n = Number(raw);
  if (!raw || !Number.isFinite(n)) return APPROVAL_WAIT_MS;
  return Math.min(APPROVAL_WAIT_MS, Math.max(MIN_APPROVAL_WAIT_MS, Math.round(n)));
}
