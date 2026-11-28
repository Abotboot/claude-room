import { describe, expect, it, vi } from 'vitest';
import { createApprover } from '../web/src/net/approver';

const TOKEN = 'a'.repeat(64);
const ID = 'b'.repeat(32);
const REQ = { id: ID, nonce: 'c'.repeat(32) };

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

describe('approver (web client for Allow / Deny)', () => {
  it('fetches the token once from the same-origin bootstrap and sends decisions with it', async () => {
    const fetchFn = vi.fn(async (url: string, _init?: RequestInit) =>
      url === '/api/bootstrap' ? json(200, { token: TOKEN }) : json(204),
    );
    const approver = createApprover(fetchFn);
    expect(await approver.decide(REQ, 'allow')).toBe('ok');
    expect(await approver.decide(REQ, 'deny')).toBe('ok');
    const boots = fetchFn.mock.calls.filter(([u]) => u === '/api/bootstrap');
    expect(boots).toHaveLength(1);
    expect(boots[0]?.[1]).toMatchObject({ credentials: 'same-origin', cache: 'no-store' });
    const [url, init] = fetchFn.mock.calls[1] ?? [];
    expect(url).toBe('/api/decision');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)['x-claude-room-token']).toBe(TOKEN);
    expect(JSON.parse(String(init?.body))).toEqual({
      id: ID,
      nonce: 'c'.repeat(32),
      decision: 'allow',
    });
  });

  it('reports a request that is no longer pending', async () => {
    const approver = createApprover(async (url: string) =>
      url === '/api/bootstrap' ? json(200, { token: TOKEN }) : json(404),
    );
    expect(await approver.decide(REQ, 'allow')).toBe('gone');
  });

  it('reports errors and retries the bootstrap after a failure', async () => {
    let boot = 0;
    const approver = createApprover(async (url: string) => {
      if (url === '/api/bootstrap') return ++boot === 1 ? json(403) : json(200, { token: TOKEN });
      return json(204);
    });
    expect(await approver.decide(REQ, 'allow')).toBe('error');
    expect(await approver.decide(REQ, 'allow')).toBe('ok');
  });

  it('drops a token the server no longer accepts (server restarted)', async () => {
    let decision = 0;
    const approver = createApprover(async (url: string) => {
      if (url === '/api/bootstrap') return json(200, { token: TOKEN });
      return ++decision === 1 ? json(403) : json(204);
    });
    expect(await approver.decide(REQ, 'allow')).toBe('error');
    expect(await approver.decide(REQ, 'allow')).toBe('ok');
  });

  it('treats network failures and odd bootstrap bodies as errors', async () => {
    const down = createApprover(async () => {
      throw new Error('offline');
    });
    expect(await down.decide(REQ, 'deny')).toBe('error');
    const odd = createApprover(async () => json(200, { token: 42 }));
    expect(await odd.decide(REQ, 'deny')).toBe('error');
  });
});
