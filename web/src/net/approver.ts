import type { Decision } from '../../../src/shared/hook-output';
import { createPageToken, type FetchFn } from './page-token';

export type DecideResult = 'ok' | 'gone' | 'error';

/** The exact pending request a click answers: its id and its one-time nonce. */
export interface ApprovalTarget {
  readonly id: string;
  readonly nonce: string;
}

export interface Approver {
  decide(target: ApprovalTarget, decision: Decision): Promise<DecideResult>;
}

/**
 * Sends Allow / Deny clicks to the local server. The per-launch token comes only from the
 * same-origin bootstrap and lives in memory (never in storage or the URL).
 */
export function createApprover(fetchFn: FetchFn, tokens = createPageToken(fetchFn)): Approver {
  return {
    async decide({ id, nonce }, decision) {
      try {
        const t = await tokens.get();
        if (!t) return 'error';
        const res = await fetchFn('/api/decision', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json', 'x-claude-room-token': t },
          body: JSON.stringify({ id, nonce, decision }),
        });
        if (res.status === 204) return 'ok';
        if (res.status === 404) return 'gone';
        if (res.status === 403) tokens.reset();
        return 'error';
      } catch {
        return 'error';
      }
    },
  };
}
