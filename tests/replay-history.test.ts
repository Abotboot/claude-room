import { afterEach, describe, expect, it, vi } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import {
  appendPage,
  eventsUrl,
  HISTORY_MS,
  loadHistory,
  loadHistoryRange,
} from '../web/src/replay/history';
import { hooks } from './fixtures/hooks';

const ev = (at: number, payload: unknown = hooks.prompt): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};

describe('eventsUrl', () => {
  it('builds the API query', () => {
    expect(eventsUrl(5, 10)).toBe('/api/events?from=5&to=10&limit=10000');
    expect(HISTORY_MS).toBe(24 * 60 * 60_000);
  });
});

describe('appendPage', () => {
  it('validates raw events and drops junk', () => {
    const r = appendPage([], { events: [ev(1), { kind: 'bad' }], truncated: false });
    expect(r.events.map((e) => e.at)).toEqual([1]);
    expect(r.next).toBeNull();
  });

  it('rejects a body that is not a page', () => {
    expect(appendPage([ev(1)], 'nope')).toEqual({ events: [ev(1)], next: null });
  });

  it('asks for the next page from the last timestamp when truncated', () => {
    const r = appendPage([], { events: [ev(1), ev(2), ev(2)], truncated: true });
    expect(r.next).toBe(2);
  });

  it('skips events already seen at the page boundary', () => {
    const first = [ev(1), ev(2, hooks.sessionStart), ev(2, hooks.prompt)];
    const page = {
      events: [ev(2, hooks.sessionStart), ev(2, hooks.prompt), ev(2, hooks.stop), ev(3)],
      truncated: false,
    };
    const r = appendPage(first, page);
    expect(r.events.map((e) => `${e.at}:${e.kind}`)).toEqual([
      '1:prompt',
      '2:session_start',
      '2:prompt',
      '2:stop',
      '3:prompt',
    ]);
  });

  it('stops paging when a page brings nothing new', () => {
    const first = [ev(2), ev(2)];
    const r = appendPage(first, { events: [ev(2), ev(2)], truncated: true });
    expect(r.next).toBeNull();
  });
});

describe('loadHistory', () => {
  afterEach(() => vi.unstubAllGlobals());

  const reply = (status: number, body: unknown) =>
    Promise.resolve({ ok: status === 200, status, json: () => Promise.resolve(body) });

  it('follows pages until the server says it is done', async () => {
    const pages = [
      { events: [ev(1), ev(2)], truncated: true },
      { events: [ev(2), ev(3)], truncated: false },
    ];
    const urls: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      urls.push(url);
      return reply(200, pages[urls.length - 1]);
    });
    const events = await loadHistory(0, 10);
    expect(events.map((e) => e.at)).toEqual([1, 2, 3]);
    expect(urls).toEqual([eventsUrl(0, 10), eventsUrl(2, 10)]);
  });

  it('says whether every page was read', async () => {
    let n = 0;
    vi.stubGlobal('fetch', () => {
      n += 1;
      return reply(200, { events: [ev(n)], truncated: true });
    });
    const cut = await loadHistoryRange(0, 100);
    expect(cut.complete).toBe(false);
    expect(cut.events).toHaveLength(5);
    vi.stubGlobal('fetch', () => reply(200, { events: [ev(1)], truncated: false }));
    expect((await loadHistoryRange(0, 100)).complete).toBe(true);
  });

  it('explains when history is off or failing', async () => {
    vi.stubGlobal('fetch', () => reply(503, {}));
    await expect(loadHistory(0, 10)).rejects.toThrow('History is off');
    vi.stubGlobal('fetch', () => reply(500, {}));
    await expect(loadHistory(0, 10)).rejects.toThrow('Could not load history');
  });
});
