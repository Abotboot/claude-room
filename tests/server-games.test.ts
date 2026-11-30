import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { forPhone, phoneConfig } from '../src/server/phone-feed';
import { startServer, type RoomServer } from '../src/server/server';
import { emptyLedger } from '../src/shared/coin-ledger';
import { COIN_RULES } from '../src/shared/coin-rules';
import { emptyConfig, parseConfig, withBugHunt, withGames } from '../src/shared/config';
import { puzzleForDay } from '../src/shared/daily-puzzle';
import { localDayNumber } from '../src/shared/levels';
import { createRoom } from '../src/shared/reducer';
import { hooks } from './fixtures/hooks';

let server: RoomServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

const home = () => mkdtempSync(join(tmpdir(), 'claude-room-games-'));

const http = (
  port: number,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; json: Record<string, unknown> }> =>
  new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        method,
        path,
        headers: {
          host: `127.0.0.1:${port}`,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, json: data ? JSON.parse(data) : {} }),
        );
      },
    );
    req.on('error', reject);
    if (body !== undefined) req.write(JSON.stringify(body));
    req.end();
  });

const games = (port: number, on: boolean) =>
  http(port, 'PUT', '/api/config', withGames(emptyConfig(), on));
const event = (port: number, payload: object) => http(port, 'POST', '/event', payload);

async function office(coins = 0, extra: object = {}) {
  const dir = home();
  const coinFile = join(dir, 'coins.json');
  if (coins > 0) writeFileSync(coinFile, JSON.stringify({ ...emptyLedger(), earned: coins }));
  server = await startServer({ port: 0, coinFile, configFile: join(dir, 'config.json'), ...extra });
  return { port: server.port, coinFile };
}

describe('games on the server', () => {
  it('ignores every game route and counts nothing while games are off', async () => {
    const { port, coinFile } = await office();
    await event(port, hooks.sessionEnd);
    for (const path of ['/api/games/coins', '/api/games/bugs', '/api/games/puzzle'])
      expect((await http(port, 'GET', path)).status).toBe(404);
    expect((await http(port, 'POST', '/api/games/buy', { item: 'plant-palm' })).status).toBe(404);
    const answer = { day: localDayNumber(Date.now()), choice: 0 };
    expect((await http(port, 'POST', '/api/games/puzzle', answer)).status).toBe(404);
    await server?.close();
    server = null;
    expect(existsSync(coinFile)).toBe(false);
  });

  it('turns on from the config, earns from real events and turns off again', async () => {
    const { port, coinFile } = await office();
    expect((await games(port, true)).status).toBe(200);
    await event(port, hooks.sessionEnd);
    const coins = await http(port, 'GET', '/api/games/coins');
    expect(coins.status).toBe(200);
    expect(coins.json.balance).toBe(COIN_RULES.session.coins);
    await games(port, false);
    expect((await http(port, 'GET', '/api/games/coins')).status).toBe(404);
    expect(JSON.parse(readFileSync(coinFile, 'utf8')).earned).toBe(COIN_RULES.session.coins);
  });

  it('sells for coins, and refuses short funds, a second sale and junk', async () => {
    const { port } = await office(30);
    await games(port, true);
    const sold = await http(port, 'POST', '/api/games/buy', { item: 'plant-palm' });
    expect(sold.status).toBe(200);
    expect(sold.json.owned).toEqual(['plant-palm']);
    const poor = await http(port, 'POST', '/api/games/buy', { item: 'trophy-gold' });
    expect(poor.status).toBe(402);
    expect(poor.json.error).toBe('funds');
    const again = await http(port, 'POST', '/api/games/buy', { item: 'plant-palm' });
    expect(again.status).toBe(409);
    expect((await http(port, 'POST', '/api/games/buy', { item: 'BAD!' })).status).toBe(400);
    expect((await http(port, 'POST', '/api/games/buy', { item: 'desk-gold' })).status).toBe(404);
    const use = await http(port, 'POST', '/api/games/use', { category: 'plant', item: null });
    expect(use.json.using).toEqual({});
    expect((await http(port, 'GET', '/api/games/coins')).json.balance).toBe(5);
  });

  it('takes one answer a day to the puzzle and pays only a right one', async () => {
    const { port, coinFile } = await office();
    await games(port, true);
    const today = await http(port, 'GET', '/api/games/puzzle');
    expect(today.status).toBe(200);
    const day = today.json.day as number;
    expect(today.json).toEqual({ day, choice: null, correct: null });
    const right = puzzleForDay(day).answer;
    const stale = await http(port, 'POST', '/api/games/puzzle', { day: day - 1, choice: right });
    expect(stale.status).toBe(409);
    expect(stale.json.error).toBe('stale');
    expect((await http(port, 'POST', '/api/games/puzzle', { day, choice: 'a' })).status).toBe(400);
    const ok = await http(port, 'POST', '/api/games/puzzle', { day, choice: right });
    expect(ok.status).toBe(200);
    expect(ok.json.coins).toBe(COIN_RULES.puzzle.coins);
    expect(ok.json.puzzle).toEqual({ day, choice: right, correct: true });
    expect((ok.json.view as { balance: number }).balance).toBe(COIN_RULES.puzzle.coins);
    const again = await http(port, 'POST', '/api/games/puzzle', { day, choice: right });
    expect(again.status).toBe(409);
    expect(again.json.error).toBe('answered');
    expect(JSON.parse(readFileSync(coinFile, 'utf8')).puzzle).toEqual(ok.json.puzzle);
  });

  it('lets the page add coins only by squashing a real failure, once', async () => {
    const { port } = await office();
    await games(port, true);
    await event(port, hooks.bashFail);
    const bugs = (await http(port, 'GET', '/api/games/bugs')).json.bugs as { id: string }[];
    expect(bugs).toHaveLength(1);
    const id = bugs[0]?.id ?? '';
    expect((await http(port, 'POST', '/api/games/squash', { failure: id })).status).toBe(200);
    expect((await http(port, 'POST', '/api/games/squash', { failure: id })).status).toBe(409);
    const fake = await http(port, 'POST', '/api/games/squash', { failure: '0123456789abcdef' });
    expect(fake.status).toBe(404);
    expect((await http(port, 'GET', '/api/games/coins')).json.balance).toBe(COIN_RULES.bug.coins);
  });

  it('lists what failed and pays more for a golden bug whose step worked later', async () => {
    const { port } = await office();
    await games(port, true);
    await event(port, hooks.bashFail);
    await event(port, { ...hooks.bashFail, tool_input: { command: 'npm run lint' } });
    await event(port, { ...hooks.bashFail, hook_event_name: 'PostToolUse' });
    type Bug = { id: string; fixed: boolean; text: string; project: string; agent: string };
    const bugs = (await http(port, 'GET', '/api/games/bugs')).json.bugs as Bug[];
    expect(bugs.map((b) => b.fixed)).toEqual([false, true]);
    expect(bugs[1]?.text).toContain('npm test');
    expect(bugs[1]?.project).toBe(hooks.bashFail.cwd.split('/').pop());
    const gold = await http(port, 'POST', '/api/games/squash', { failure: bugs[1]?.id });
    expect(gold.json.coins).toBe(COIN_RULES.bug.coins * 3);
    const plain = await http(port, 'POST', '/api/games/squash', { failure: bugs[0]?.id });
    expect(plain.json.coins).toBe(COIN_RULES.bug.coins);
  });

  it('closes the bug routes while Bug Hunt is off', async () => {
    const { port } = await office();
    await http(port, 'PUT', '/api/config', withBugHunt(withGames(emptyConfig(), true), false));
    await event(port, hooks.bashFail);
    expect((await http(port, 'GET', '/api/games/bugs')).status).toBe(404);
    const id = '0123456789abcdef';
    expect((await http(port, 'POST', '/api/games/squash', { failure: id })).status).toBe(404);
    expect((await http(port, 'GET', '/api/games/coins')).status).toBe(200);
    await games(port, true);
    expect((await http(port, 'GET', '/api/games/bugs')).json.bugs).toHaveLength(1);
  });

  it('refuses other sites, plain forms, unknown routes and floods', async () => {
    const { port } = await office(100, {
      gameLimits: { shop: { limit: 2, windowMs: 60_000 }, squash: { limit: 1, windowMs: 60_000 } },
    });
    await games(port, true);
    const evil = { origin: 'http://evil.example' };
    expect((await http(port, 'POST', '/api/games/buy', { item: 'plant-palm' }, evil)).status).toBe(
      403,
    );
    expect((await http(port, 'GET', '/api/games/coins', undefined, evil)).status).toBe(403);
    const form = await http(port, 'POST', '/api/games/buy', undefined, {
      'content-type': 'text/plain',
    });
    expect(form.status).toBe(403);
    expect((await http(port, 'POST', '/api/games/sell', { item: 'x' })).status).toBe(404);
    expect((await http(port, 'GET', '/api/games/other')).status).toBe(404);
    expect((await http(port, 'DELETE', '/api/games/coins')).status).toBe(405);
    await http(port, 'POST', '/api/games/buy', { item: 'plant-palm' });
    await http(port, 'POST', '/api/games/buy', { item: 'plant-bonsai' });
    expect((await http(port, 'POST', '/api/games/buy', { item: 'lamp-lava' })).status).toBe(429);
  });
});

describe('games and the config', () => {
  it('keeps the switch only when it is on', () => {
    expect(withGames(emptyConfig(), true)).toEqual({ version: 1, projects: {}, games: true });
    expect(withGames(withGames(emptyConfig(), true), false)).toEqual(emptyConfig());
    expect(parseConfig({ version: 1, projects: {}, games: true })?.games).toBe(true);
    expect(parseConfig({ version: 1, projects: {}, games: false })).toEqual(emptyConfig());
    expect(parseConfig({ version: 1, projects: {}, games: 'yes' })).toBeNull();
  });

  it('never tells a phone that games are on', () => {
    const on = { ...withGames(emptyConfig(), true), dailyBudgetUsd: 5 };
    expect(phoneConfig(on)).toEqual(emptyConfig());
    expect(forPhone({ type: 'config', config: on })).toEqual({
      type: 'config',
      config: emptyConfig(),
    });
    const hello = forPhone({
      type: 'hello',
      state: createRoom(),
      log: [],
      config: on,
      approvals: [],
    });
    expect(hello.type === 'hello' && hello.config.games).toBeUndefined();
  });
});
