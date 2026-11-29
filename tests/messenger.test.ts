import { describe, expect, it, vi } from 'vitest';
import { createApprover } from '../web/src/net/approver';
import { createMessenger } from '../web/src/net/messenger';
import { createPageToken } from '../web/src/net/page-token';

const TOKEN = 'a'.repeat(64);
const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

describe('messenger (web client for messages to agents)', () => {
  it('sends with the page token, shared with the approver (one bootstrap)', async () => {
    const fetchFn = vi.fn(async (url: string, _init?: RequestInit) =>
      url === '/api/bootstrap' ? json(200, { token: TOKEN }) : json(201, {}),
    );
    const tokens = createPageToken(fetchFn);
    const messenger = createMessenger(fetchFn, tokens);
    createApprover(fetchFn, tokens);
    expect(await messenger.send('sess-1', 'run the tests')).toBe('ok');
    expect(await messenger.cancel('sess-1', 'b'.repeat(24))).toBe('ok');
    expect(fetchFn.mock.calls.filter(([u]) => u === '/api/bootstrap')).toHaveLength(1);
    const [url, init] = fetchFn.mock.calls[1] ?? [];
    expect(url).toBe('/api/message');
    expect((init?.headers as Record<string, string>)['x-claude-room-token']).toBe(TOKEN);
    expect(JSON.parse(String(init?.body))).toEqual({ session: 'sess-1', text: 'run the tests' });
    expect(fetchFn.mock.calls[2]?.[0]).toBe('/api/message/cancel');
  });

  it('maps answers: busy, gone, error, and fetches the token again after a 403', async () => {
    let status = 409;
    const fetchFn = vi.fn(async (url: string) =>
      url === '/api/bootstrap' ? json(200, { token: TOKEN }) : json(status),
    );
    const m = createMessenger(fetchFn);
    expect(await m.send('s', 'hi')).toBe('busy');
    status = 404;
    expect(await m.send('s', 'hi')).toBe('gone');
    status = 403;
    expect(await m.send('s', 'hi')).toBe('error');
    status = 201;
    expect(await m.send('s', 'hi')).toBe('ok');
    expect(fetchFn.mock.calls.filter(([u]) => u === '/api/bootstrap')).toHaveLength(2);
  });

  it('reports an error when the bootstrap is refused or the network fails', async () => {
    expect(await createMessenger(async () => json(403)).send('s', 'hi')).toBe('error');
    const down = createMessenger(async () => {
      throw new Error('offline');
    });
    expect(await down.send('s', 'hi')).toBe('error');
  });
});
