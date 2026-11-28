import type { Decision } from '../../../src/shared/hook-output';

export type DecideResult = 'ok' | 'gone' | 'error';

/** The exact pending request a click answers: its id and its one-time nonce. */
export interface ApprovalTarget {
  readonly id: string;
  readonly nonce: string;
}

export interface Approver {
  decide(target: ApprovalTarget, decision: Decision): Promise<DecideResult>;
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Sends Allow / Deny clicks to the local server. The per-launch token comes only from the
 * same-origin bootstrap and lives in memory (never in storage or the URL).
 */
export function createApprover(fetchFn: FetchFn): Approver {
  let token: string | null = null;

  const loadToken = async (): Promise<string | null> => {
    if (token) return token;
    const res = await fetchFn('/api/bootstrap', { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) return null;
    const body = (await res.json()) as { token?: unknown };
    token = typeof body.token === 'string' ? body.token : null;
    return token;
  };

  return {
    async decide({ id, nonce }, decision) {
      try {
        const t = await loadToken();
        if (!t) return 'error';
        const res = await fetchFn('/api/decision', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json', 'x-claude-room-token': t },
          body: JSON.stringify({ id, nonce, decision }),
        });
        if (res.status === 204) return 'ok';
        if (res.status === 404) return 'gone';
        if (res.status === 403) token = null;
        return 'error';
      } catch {
        return 'error';
      }
    },
  };
}
