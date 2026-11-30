import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectLive, SILENT_MS, type FeedHandlers, type LiveDeps } from '../web/src/net/socket';
import { countNodes } from '../web/src/scene/scene-size';
import { createRoom } from '../src/shared/reducer';
import { emptyConfig } from '../src/shared/config';

/** A browser WebSocket stand-in the test drives by hand. */
class FakeSocket {
  onopen: (() => void) | null = null;
  onmessage: ((m: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  closed = false;
  close() {
    this.closed = true;
    this.onclose?.();
  }
  /** The server went away (restart, dropped line). */
  drop() {
    this.onclose?.();
  }
  open() {
    this.onopen?.();
  }
  say(msg: unknown) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
}

const hello = (log: unknown[] = []) => ({
  type: 'hello',
  state: createRoom(),
  log,
  config: emptyConfig(),
  approvals: [],
});
const entry = (text: string) => ({ at: 1, kind: 'tool', project: 'p', agentName: 'a', text });

let sockets: FakeSocket[] = [];
let wake: () => void = () => undefined;
let calls: { status: string[]; logs: Array<{ n: number; replace: boolean }>; approvals: number[] };
let handlers: FeedHandlers;
const deps: LiveDeps = {
  url: 'ws://test/ws',
  open: () => {
    const s = new FakeSocket();
    sockets.push(s);
    return s as unknown as WebSocket;
  },
  now: () => Date.now(),
  onWake: (l) => void (wake = l),
};
const last = () => sockets[sockets.length - 1] as FakeSocket;

beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
  calls = { status: [], logs: [], approvals: [] };
  handlers = {
    onState: () => undefined,
    onLog: (e, replace) => void calls.logs.push({ n: e.length, replace: replace === true }),
    onNote: () => undefined,
    onStatus: (s) => void calls.status.push(s),
    onConfig: () => undefined,
    onApprovals: (items) => void calls.approvals.push(items.length),
    onGithub: () => undefined,
  };
});
afterEach(() => vi.useRealTimers());

describe('live feed recovery', () => {
  it('passes on valid workflow boards and drops malformed ones', () => {
    const got: number[] = [];
    const stop = connectLive({ ...handlers, onWorkflows: (b) => void got.push(b.length) }, deps);
    last().open();
    last().say({ type: 'workflows', runs: 'nope' });
    last().say({ type: 'workflows', runs: [{ id: 'x' }] });
    expect(got).toEqual([0, 0]);
    stop();
  });

  it('a hello replaces the log, so a reconnect never doubles the rows', () => {
    const stop = connectLive(handlers, deps);
    last().open();
    last().say(hello([entry('a'), entry('b')]));
    last().say({ type: 'event', entry: entry('c') });
    last().drop();
    vi.advanceTimersByTime(500);
    last().open();
    last().say(hello([entry('a'), entry('b'), entry('c')]));
    expect(calls.logs).toEqual([
      { n: 2, replace: true },
      { n: 1, replace: false },
      { n: 3, replace: true },
    ]);
    stop();
  });

  it('comes back after a server restart, backing off up to 5s', () => {
    const stop = connectLive(handlers, deps);
    last().open();
    // Server down: every try fails at once.
    const waits: number[] = [];
    for (let i = 0; i < 6; i++) {
      const before = sockets.length;
      last().drop();
      let waited = 0;
      while (sockets.length === before) {
        vi.advanceTimersByTime(100);
        waited += 100;
      }
      waits.push(waited);
    }
    expect(waits).toEqual([500, 1000, 2000, 4000, 5000, 5000]);
    // Back up: live again, and the backoff starts over.
    last().open();
    expect(calls.status.at(-1)).toBe('live');
    last().drop();
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(8);
    stop();
  });

  it('clears approvals when the line drops (they come back with the next hello)', () => {
    const stop = connectLive(handlers, deps);
    last().open();
    last().drop();
    expect(calls.status).toEqual(['connecting', 'live', 'offline']);
    expect(calls.approvals).toEqual([0]);
    stop();
  });

  it('reconnects at once when the page is shown again, not after the backoff', () => {
    const stop = connectLive(handlers, deps);
    for (let i = 0; i < 5; i++) {
      last().drop();
      vi.runOnlyPendingTimers();
    }
    last().drop();
    const before = sockets.length;
    wake();
    expect(sockets).toHaveLength(before + 1);
    // A live, chatty line is left alone.
    last().open();
    last().say({ type: 'ping' });
    wake();
    expect(sockets).toHaveLength(before + 1);
    stop();
  });

  it('treats a line that has been silent too long as dead', () => {
    const stop = connectLive(handlers, deps);
    last().open();
    last().say(hello());
    // Pings keep it alive.
    for (let t = 0; t < SILENT_MS * 2; t += 25_000) {
      vi.advanceTimersByTime(25_000);
      last().say({ type: 'ping' });
    }
    expect(sockets).toHaveLength(1);
    // Then nothing at all (the laptop slept, the line died without a close).
    vi.advanceTimersByTime(SILENT_MS + SILENT_MS / 2);
    expect(sockets[0]?.closed).toBe(true);
    expect(sockets.length).toBeGreaterThan(1);
    expect(calls.status).toContain('offline');
    stop();
  });

  it('stops for good when asked, without reconnecting', () => {
    const stop = connectLive(handlers, deps);
    last().open();
    stop();
    vi.advanceTimersByTime(SILENT_MS * 3);
    wake();
    expect(sockets).toHaveLength(1);
    expect(sockets[0]?.closed).toBe(true);
  });

  it('ignores junk and unknown messages', () => {
    const stop = connectLive(handlers, deps);
    last().open();
    last().onmessage?.({ data: 'not json' });
    last().say({ type: 'something-new' });
    expect(calls.logs).toEqual([]);
    stop();
  });
});

describe('scene size', () => {
  it('counts every node, the root included', () => {
    expect(countNodes({})).toBe(1);
    expect(countNodes({ children: [{}, { children: [{}, {}] }] })).toBe(5);
  });
});
