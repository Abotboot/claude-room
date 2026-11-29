import { request } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { GithubData } from '../src/server/github/collect';
import type { GithubSource } from '../src/server/github/source';
import { forPhone, withoutApprovals } from '../src/server/phone-feed';
import { startServer, type RoomServer } from '../src/server/server';
import { githubOff, type GithubView } from '../src/shared/github';
import { hooks } from './fixtures/hooks';
import { fakeClock } from './helpers/github-fakes';

const DATA: GithubData = {
  prs: [
    {
      repo: 'octo/app',
      number: 7,
      title: 'Add cart',
      branch: 'feat/cart',
      url: 'https://github.com/octo/app/pull/7',
      draft: false,
      mine: true,
      checks: 'failure',
    },
  ],
  reviews: [],
  notifications: { count: 2, more: false, latest: [] },
  desks: [],
};

let server: RoomServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

const get = (path: string, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const port = server?.port ?? 0;
    const req = request(
      { host: '127.0.0.1', port, path, headers: { host: `127.0.0.1:${port}`, ...headers } },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      },
    );
    req.on('error', reject);
    req.end();
  });

/** Connects a websocket and collects the GitHub views it receives. */
function watch(origin: string | null) {
  const port = server?.port ?? 0;
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
    headers: origin ? { origin } : {},
  });
  const views: GithubView[] = [];
  ws.on('message', (m) => {
    const msg = JSON.parse(String(m)) as { type: string; github?: GithubView };
    if (msg.type === 'github' && msg.github) views.push(msg.github);
  });
  const opened = new Promise<void>((resolve) => ws.on('open', () => resolve()));
  return { ws, views, opened };
}

const until = async (check: () => boolean) => {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 10));
  expect(check()).toBe(true);
};

describe('GitHub in the office on the server', () => {
  it('is off by default: no source, the "off" view, nothing polled', async () => {
    server = await startServer({ port: 0, webDir: null });
    const res = await get('/api/github');
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual(githubOff());
    const page = watch(`http://127.0.0.1:${server.port}`);
    await until(() => page.views.length > 0);
    expect(page.views[0]).toEqual(githubOff());
    page.ws.close();
  });

  it('polls only while the page is open and sends data only to the page', async () => {
    const clock = fakeClock();
    let calls = 0;
    const seen: (readonly string[])[] = [];
    const source: GithubSource = {
      load: (cwds) => {
        calls += 1;
        seen.push(cwds);
        return Promise.resolve(DATA);
      },
    };
    server = await startServer({ port: 0, webDir: null, github: { source, clock } });
    await post(hooks.sessionStart);
    await clock.advance(10 * 60_000);
    expect(calls).toBe(0);

    const tool = watch(null);
    await tool.opened;
    await clock.advance(0);
    expect(calls).toBe(0);

    const page = watch(`http://127.0.0.1:${server.port}`);
    await page.opened;
    await clock.advance(0);
    await until(() => page.views.some((v) => v.state === 'ready'));
    expect(calls).toBe(1);
    expect(seen[0]).toEqual([hooks.sessionStart.cwd]);
    expect(page.views.at(-1)?.prs[0]?.title).toBe('Add cart');
    // Local tools without an Origin never get it.
    expect(tool.views.every((v) => v.state === 'off' && v.prs.length === 0)).toBe(true);

    const local = await get('/api/github', { origin: `http://127.0.0.1:${server.port}` });
    expect(JSON.parse(local.body).state).toBe('ready');
    const foreign = await get('/api/github', { origin: 'http://localhost:9999' });
    expect(foreign.status).toBe(403);
    const rebinding = await get('/api/github', { host: 'evil.test' });
    expect(rebinding.status).not.toBe(200);

    page.ws.close();
    tool.ws.close();
    await until(() => clock.pending() === 0);
    await clock.advance(30 * 60_000);
    expect(calls).toBe(1);
  });

  it('never gives phones or local tools the data', () => {
    const msg = { type: 'github' as const, github: { ...githubOff(), state: 'ready' as const } };
    expect(forPhone(msg)).toEqual({ type: 'github', github: githubOff() });
    expect(withoutApprovals(msg)).toEqual({ type: 'github', github: githubOff() });
  });
});

function post(body: unknown): Promise<number> {
  return new Promise((resolve, reject) => {
    const port = server?.port ?? 0;
    const data = JSON.stringify(body);
    const req = request(
      {
        host: '127.0.0.1',
        port,
        method: 'POST',
        path: '/event',
        headers: { host: `127.0.0.1:${port}`, 'content-type': 'application/json' },
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode ?? 0));
      },
    );
    req.on('error', reject);
    req.end(data);
  });
}
