/**
 * Games add-on on the server. While games are off (the default) nothing here runs: no ledger
 * is read or written, no event is counted, and every /api/games/ route answers 404. Games are
 * for the page on this computer only; phones never get them.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { BuyBodySchema, SquashBodySchema, UseBodySchema } from '../../shared/coin-shop';
import type { RoomEvent } from '../../shared/events';
import { PuzzleBodySchema } from '../../shared/puzzle-view';
import type { GithubView } from '../../shared/github';
import { isCrossSiteRead, isJson, isSameOriginOrNone, readJson, send } from '../http';
import { createRateLimiter, type RateRule } from '../rate-limit';
import type { EventStore } from '../store/types';
import { createCoinTracker, type CoinTracker } from './coin-tracker';

/** A shop or squash body is tiny. */
const BODY_LIMIT = 1_024;

export const GAME_LIMITS: Readonly<Record<string, RateRule>> = {
  shop: { limit: 30, windowMs: 60_000 },
  squash: { limit: 60, windowMs: 60_000 },
  puzzle: { limit: 20, windowMs: 60_000 },
};

export interface GamesOptions {
  readonly file: string | null;
  readonly store: EventStore | null;
  readonly now: () => number;
  readonly github: boolean;
  readonly limits?: Readonly<Record<string, RateRule>>;
}

export interface Games {
  /** Turns the coin work on (reads the ledger and catches up) or off (saves and stops). */
  setOn(on: boolean): void;
  readonly on: boolean;
  /** Bug Hunt on or off (on by default while games are on): its routes answer 404 while off. */
  setBugs(on: boolean): void;
  add(event: RoomEvent): void;
  github(view: GithubView): void;
  tick(): void;
  flush(): void;
  /** Answers an /api/games/ request (404 while off or for anyone but this computer). */
  handle(req: IncomingMessage, res: ServerResponse, url: string, local: boolean): Promise<void>;
}

type Post = (t: CoinTracker, body: unknown, res: ServerResponse) => void;

const ERROR_STATUS: Readonly<Record<string, number>> = {
  unknown: 404,
  'not-owned': 409,
  owned: 409,
  squashed: 409,
  answered: 409,
  stale: 409,
  funds: 402,
};

function answer(t: CoinTracker, res: ServerResponse, r: { ok: boolean; error?: string }): void {
  if (r.ok) return send(res, 200, t.view());
  send(res, ERROR_STATUS[r.error ?? ''] ?? 400, { error: r.error, view: t.view() });
}

const POSTS: Readonly<Record<string, readonly [string, Post]>> = {
  '/api/games/buy': [
    'shop',
    (t, body, res) => {
      const b = BuyBodySchema.safeParse(body);
      if (!b.success) return send(res, 400, { error: 'invalid body' });
      answer(t, res, t.buy(b.data.item));
    },
  ],
  '/api/games/use': [
    'shop',
    (t, body, res) => {
      const b = UseBodySchema.safeParse(body);
      if (!b.success) return send(res, 400, { error: 'invalid body' });
      answer(t, res, t.use(b.data.category, b.data.item));
    },
  ],
  '/api/games/squash': [
    'squash',
    (t, body, res) => {
      const b = SquashBodySchema.safeParse(body);
      if (!b.success) return send(res, 400, { error: 'invalid body' });
      const r = t.squash(b.data.failure);
      // The coins this squash paid: a golden bug pays more, nothing past the day's limit.
      if (r.ok) return send(res, 200, { ...t.view(), coins: r.coins });
      answer(t, res, r);
    },
  ],
  '/api/games/puzzle': [
    'puzzle',
    (t, body, res) => {
      const b = PuzzleBodySchema.safeParse(body);
      if (!b.success) return send(res, 400, { error: 'invalid body' });
      const r = t.answer(b.data.day, b.data.choice);
      // The coins paid (0 for a wrong answer), the coins now and today's answer.
      if (r.ok) return send(res, 200, { puzzle: t.puzzle(), coins: r.coins, view: t.view() });
      send(res, ERROR_STATUS[r.error] ?? 400, { error: r.error, puzzle: t.puzzle() });
    },
  ],
};

function handleGet(t: CoinTracker, req: IncomingMessage, res: ServerResponse, url: string): void {
  if (isCrossSiteRead(req)) return send(res, 403, { error: 'forbidden origin' });
  if (url === '/api/games/coins') return send(res, 200, t.view());
  if (url === '/api/games/bugs') return send(res, 200, { bugs: t.bugs() });
  if (url === '/api/games/puzzle') return send(res, 200, t.puzzle());
  send(res, 404, { error: 'not found' });
}

export function createGames(opts: GamesOptions): Games {
  let tracker: CoinTracker | null = null;
  let bugsOn = true;
  const limiter = createRateLimiter(opts.limits ?? GAME_LIMITS, opts.now);
  const make = () =>
    createCoinTracker({ file: opts.file, store: opts.store, now: opts.now, github: opts.github });

  async function handlePost(
    t: CoinTracker,
    req: IncomingMessage,
    res: ServerResponse,
    url: string,
  ) {
    const route = POSTS[url];
    if (!route) {
      req.resume();
      return send(res, 404, { error: 'not found' });
    }
    // A cross-site form cannot send JSON without a preflight; a foreign page is refused.
    if (!isSameOriginOrNone(req) || !isJson(req)) {
      req.resume();
      return send(res, 403, { error: 'forbidden' });
    }
    const [rule, run] = route;
    const rate = limiter.take(rule);
    if (!rate.ok) {
      req.resume();
      return send(res, 429, { error: 'too many requests' });
    }
    const body = await readJson(req, res, BODY_LIMIT);
    if (body) run(t, body.value, res);
  }

  return {
    get on() {
      return tracker !== null;
    },
    setBugs(on) {
      bugsOn = on;
    },
    setOn(on) {
      if (on && !tracker) tracker = make();
      if (!on && tracker) {
        tracker.flush();
        tracker = null;
      }
    },
    add: (event) => tracker?.add(event),
    github: (view) => tracker?.github(view),
    tick: () => tracker?.tick(),
    flush: () => tracker?.flush(),
    async handle(req, res, url, local) {
      const t = tracker;
      const bugRoute = url === '/api/games/bugs' || url === '/api/games/squash';
      if (!t || !local || (bugRoute && !bugsOn)) {
        req.resume();
        return send(res, 404, { error: 'not found' });
      }
      if (req.method === 'GET') return handleGet(t, req, res, url);
      if (req.method === 'POST') return handlePost(t, req, res, url);
      req.resume();
      send(res, 405, { error: 'method not allowed' });
    },
  };
}
