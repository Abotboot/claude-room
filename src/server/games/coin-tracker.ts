/**
 * Games add-on: the coin ledger on this computer. Created only while games are on. On start it
 * catches up on the stored events after the saved ledger (a new ledger counts the last week),
 * then every accepted event is folded in live. Purchases and squashes are saved at once;
 * earnings now and then (the server's tick). The file is private and checked on load.
 */
import { readFileSync } from 'node:fs';
import {
  emptyCoinAcc,
  earnCiGreen,
  foldCoins,
  openBugs,
  squash,
  type CoinAcc,
  type CoinLedger,
  type SquashResult,
} from '../../shared/coin-ledger';
import { MAX_LISTED_BUGS, type BugView } from '../../shared/bug-hunt';
import {
  buy,
  coinView,
  parseLedger,
  useItem,
  type CoinView,
  type ShopResult,
} from '../../shared/coin-shop';
import type { RoomEvent } from '../../shared/events';
import type { GithubView } from '../../shared/github';
import { localDayNumber } from '../../shared/levels';
import { answerPuzzle, puzzleView, type PuzzleResult } from '../../shared/puzzle-coins';
import type { PuzzleView } from '../../shared/puzzle-view';
import type { ShopCategory } from '../../shared/shop-catalog';
import { replacePrivateFile } from '../audit';
import { daySpans } from '../level-tracker';
import { createBugNotes } from './bug-notes';
import { readSpans, type EventStore } from '../store/types';

/** A new ledger counts this far back, so the shop is not empty on the first day. */
export const COIN_BACKFILL_DAYS = 7;
/** Earnings are saved at most this often. */
export const COIN_SAVE_MS = 30_000;
const DAY_MS = 24 * 60 * 60_000;
const DAY_LIMIT = 50_000;

export interface CoinTracker {
  add(event: RoomEvent): void;
  /** The latest GitHub view: checks that turned green pay (GitHub on only). */
  github(view: GithubView): void;
  view(): CoinView;
  /** Open bugs, newest first, with what failed when it is known. */
  bugs(): readonly BugView[];
  buy(item: string): ShopResult;
  use(category: ShopCategory, item: string | null): ShopResult;
  squash(failure: string): SquashResult;
  /** Today's puzzle answer, if any. */
  puzzle(): PuzzleView;
  /** One answer a day to the day's puzzle; pays when right. */
  answer(day: number, choice: number): PuzzleResult;
  tick(): void;
  flush(): void;
}

export interface CoinTrackerOptions {
  readonly file: string | null;
  readonly store: EventStore | null;
  readonly now: () => number;
  readonly github: boolean;
}

function loadLedger(file: string | null): CoinLedger | null {
  if (!file) return null;
  try {
    return parseLedger(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return null;
  }
}

/** Folds the stored events after the ledger (the last week for a new one). */
export function catchUpCoins(
  acc: CoinAcc,
  store: EventStore | null,
  now: number,
  github: boolean,
): CoinAcc {
  if (!store) return acc;
  const floor = now - COIN_BACKFILL_DAYS * DAY_MS;
  const from = Math.max(floor, acc.ledger.until + 1);
  if (from > now) return acc;
  return readSpans(store, daySpans(from, now), DAY_LIMIT).reduce(
    (a, day) => foldCoins(a, day.events, github),
    acc,
  );
}

const prKey = (repo: string, n: number) => `${repo}#${n}`;

export function createCoinTracker(opts: CoinTrackerOptions): CoinTracker {
  const { now, github } = opts;
  const saved = loadLedger(opts.file);
  let acc = emptyCoinAcc(saved ?? undefined);
  try {
    acc = catchUpCoins(acc, opts.store, now(), github);
  } catch (err) {
    process.emitWarning(`claude-room: coin history read failed: ${String(err)}`);
  }
  const notes = createBugNotes();
  try {
    notes.backfill(
      openBugs(acc.ledger, MAX_LISTED_BUGS),
      opts.store,
      now(),
      now() - COIN_BACKFILL_DAYS * DAY_MS,
    );
  } catch (err) {
    process.emitWarning(`claude-room: bug history read failed: ${String(err)}`);
  }
  let dirty = acc.ledger !== saved;
  let savedAt = now();
  let warned = false;
  /** Checks per pull request as last seen: only a change to green pays. */
  let checks = new Map<string, string>();

  const save = () => {
    if (!opts.file || !dirty) return;
    try {
      replacePrivateFile(opts.file, JSON.stringify(acc.ledger));
      dirty = false;
      savedAt = now();
    } catch (err) {
      if (!warned) process.emitWarning(`claude-room: coin file write failed: ${String(err)}`);
      warned = true;
    }
  };
  const set = (ledger: CoinLedger, saveNow = false) => {
    if (ledger === acc.ledger) return;
    acc = { ...acc, ledger };
    dirty = true;
    if (saveNow) save();
  };
  const settle = <T extends { ok: boolean }>(r: T & { ledger?: CoinLedger }): T => {
    if (r.ok && r.ledger) set(r.ledger, true);
    return r;
  };

  return {
    add(event) {
      notes.add(event);
      const next = foldCoins(acc, [event], github);
      if (next.ledger !== acc.ledger) dirty = true;
      acc = next;
    },
    github(view) {
      if (!github || view.state !== 'ready') return;
      const next = new Map(view.prs.map((p) => [prKey(p.repo, p.number), p.checks]));
      let ledger = acc.ledger;
      for (const [pr, state] of next) {
        const was = checks.get(pr);
        if (state === 'success' && (was === 'pending' || was === 'failure'))
          ledger = earnCiGreen(ledger, pr, now());
      }
      checks = next;
      set(ledger);
    },
    view: () => coinView(acc.ledger, github, localDayNumber(now())),
    bugs: () => notes.view(openBugs(acc.ledger, MAX_LISTED_BUGS)),
    buy: (item) => settle(buy(acc.ledger, item)),
    use: (category, item) => settle(useItem(acc.ledger, category, item)),
    squash: (failure) => settle(squash(acc.ledger, failure, now())),
    puzzle: () => puzzleView(acc.ledger, now()),
    answer: (day, choice) => settle(answerPuzzle(acc.ledger, day, choice, now())),
    tick() {
      if (dirty && now() - savedAt >= COIN_SAVE_MS) save();
    },
    flush: save,
  };
}
