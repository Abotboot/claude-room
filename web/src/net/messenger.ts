import { createPageToken, type FetchFn, type PageToken } from './page-token';

/** ok: on its way; busy: one is already waiting; gone: nothing to do (agent or message gone). */
export type SendResult = 'ok' | 'busy' | 'gone' | 'error';

export interface Messenger {
  send(session: string, text: string): Promise<SendResult>;
  cancel(session: string, id: string): Promise<SendResult>;
}

/** Sends messages to agents (opt-in, this computer only) with the same page token as approvals. */
export function createMessenger(
  fetchFn: FetchFn,
  tokens: PageToken = createPageToken(fetchFn),
): Messenger {
  const post = async (url: string, body: unknown): Promise<SendResult> => {
    try {
      const t = await tokens.get();
      if (!t) return 'error';
      const res = await fetchFn(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-claude-room-token': t },
        body: JSON.stringify(body),
      });
      if (res.ok) return 'ok';
      if (res.status === 409) return 'busy';
      if (res.status === 404) return 'gone';
      if (res.status === 403) tokens.reset();
      return 'error';
    } catch {
      return 'error';
    }
  };
  return {
    send: (session, text) => post('/api/message', { session, text }),
    cancel: (session, id) => post('/api/message/cancel', { session, id }),
  };
}
