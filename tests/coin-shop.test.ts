import { describe, expect, it } from 'vitest';
import { emptyLedger, type CoinLedger } from '../src/shared/coin-ledger';
import {
  buy,
  BuyBodySchema,
  coinView,
  parseCoinView,
  parseLedger,
  SquashBodySchema,
  useItem,
  UseBodySchema,
} from '../src/shared/coin-shop';
import { localDayNumber } from '../src/shared/levels';
import {
  CATEGORY_NAMES,
  itemsIn,
  SHOP_CATEGORIES,
  SHOP_ID,
  SHOP_ITEMS,
  shopItem,
} from '../src/shared/shop-catalog';
import { shopCard, SHOP_ERRORS, boughtNote, badgeLabel } from '../web/src/games/shop-card';

const rich = (earned: number): CoinLedger => ({ ...emptyLedger(), earned });
const ok = (r: ReturnType<typeof buy>): CoinLedger => {
  if (!r.ok) throw new Error(r.error);
  return r.ledger;
};

describe('the catalog', () => {
  it('has unique, well-formed ids and every category filled', () => {
    expect(new Set(SHOP_ITEMS.map((i) => i.id)).size).toBe(SHOP_ITEMS.length);
    for (const i of SHOP_ITEMS) {
      expect(i.id).toMatch(SHOP_ID);
      expect(i.id.startsWith(`${i.category}-`)).toBe(true);
      expect(i.price).toBeGreaterThan(0);
    }
    for (const c of SHOP_CATEGORIES) {
      expect(itemsIn(c).length).toBeGreaterThan(0);
      expect(CATEGORY_NAMES[c]).toBeTruthy();
    }
    expect(shopItem('nope')).toBeUndefined();
  });
});

describe('buying', () => {
  it('takes the price and puts the item in use', () => {
    const l = ok(buy(rich(100), 'plant-palm'));
    expect(l.spent).toBe(25);
    expect(l.owned).toEqual(['plant-palm']);
    expect(l.using).toEqual({ plant: 'plant-palm' });
  });

  it('refuses without enough coins, and spends nothing', () => {
    const l = rich(24);
    expect(buy(l, 'plant-palm')).toEqual({ ok: false, error: 'funds' });
    expect(l.spent).toBe(0);
  });

  it('refuses to sell the same item twice', () => {
    const l = ok(buy(rich(100), 'plant-palm'));
    expect(buy(l, 'plant-palm')).toEqual({ ok: false, error: 'owned' });
  });

  it('refuses anything the shop does not sell', () => {
    expect(buy(rich(1_000), 'desk-gold')).toEqual({ ok: false, error: 'unknown' });
  });

  it('switches between owned items and puts one away', () => {
    let l = ok(buy(rich(200), 'rug-sunset'));
    l = ok(buy(l, 'rug-forest'));
    expect(l.using.rug).toBe('rug-forest');
    l = ok(useItem(l, 'rug', 'rug-sunset'));
    expect(l.using.rug).toBe('rug-sunset');
    l = ok(useItem(l, 'rug', null));
    expect(l.using.rug).toBeUndefined();
    expect(l.owned).toEqual(['rug-sunset', 'rug-forest']);
  });

  it('refuses to use what is not owned or is in another category', () => {
    expect(useItem(rich(0), 'rug', 'rug-sunset')).toEqual({ ok: false, error: 'not-owned' });
    expect(useItem(rich(0), 'desk', 'rug-sunset')).toEqual({ ok: false, error: 'unknown' });
  });
});

describe('the ledger file', () => {
  it('reads back what was saved', () => {
    const l = ok(buy(rich(100), 'lamp-lava'));
    expect(parseLedger(JSON.parse(JSON.stringify(l)))).toEqual(l);
  });

  it('refuses broken or tampered ledgers', () => {
    expect(parseLedger(null)).toBeNull();
    expect(parseLedger({ ...emptyLedger(), version: 2 })).toBeNull();
    expect(parseLedger({ ...emptyLedger(), earned: -5 })).toBeNull();
    expect(parseLedger({ ...emptyLedger(), earned: 10, spent: 20 })).toBeNull();
    expect(parseLedger({ ...emptyLedger(), squashed: ['not-hex'] })).toBeNull();
  });

  it('drops items no longer sold and uses that do not match', () => {
    const l = parseLedger({
      ...emptyLedger(),
      owned: ['plant-palm', 'desk-retired', 'plant-palm'],
      using: { plant: 'plant-palm', desk: 'desk-retired', rug: 'plant-palm' },
    });
    expect(l?.owned).toEqual(['plant-palm']);
    expect(l?.using).toEqual({ plant: 'plant-palm' });
  });
});

describe('what the page is told', () => {
  const today = localDayNumber(Date.now());
  const l: CoinLedger = {
    ...rich(30),
    day: today,
    today: { task: 4, session: 5, fix: 0, ci: 5, pr: 10, bug: 1, puzzle: 0 },
    recent: [
      { at: 1, source: 'task', coins: 2 },
      { at: 2, source: 'session', coins: 5 },
    ],
  };

  it('shows the balance, the newest coins first and GitHub ways only with GitHub on', () => {
    const v = coinView(l, false, today);
    expect(v.balance).toBe(30);
    expect(v.recent.map((r) => r.at)).toEqual([2, 1]);
    expect(v.sources.map((s) => s.source)).toEqual(['task', 'session', 'fix', 'bug', 'puzzle']);
    expect(coinView(l, true, today).sources).toHaveLength(7);
    expect(parseCoinView(JSON.parse(JSON.stringify(v)))).toEqual(v);
  });

  it('shows zero for today once the day has moved on', () => {
    expect(coinView(l, false, today + 1).sources.every((s) => s.today === 0)).toBe(true);
  });

  it('refuses a malformed view', () => {
    expect(parseCoinView({ balance: -1 })).toBeNull();
  });

  it('checks the bodies the page may send', () => {
    expect(BuyBodySchema.safeParse({ item: 'plant-palm' }).success).toBe(true);
    expect(BuyBodySchema.safeParse({ item: 'plant-palm', coins: 999 }).success).toBe(false);
    expect(UseBodySchema.safeParse({ category: 'rug', item: null }).success).toBe(true);
    expect(UseBodySchema.safeParse({ category: 'roof', item: null }).success).toBe(false);
    expect(SquashBodySchema.safeParse({ failure: '0123456789abcdef' }).success).toBe(true);
    expect(SquashBodySchema.safeParse({ failure: '../../x' }).success).toBe(false);
  });
});

describe('the shop card', () => {
  const base = ok(buy(rich(100), 'plant-palm'));
  const view = coinView(base, false, localDayNumber(Date.now()));
  const rows = (readOnly: boolean) =>
    shopCard(view, readOnly).sections.flatMap((s) => s.rows.map((r) => ({ ...r, h: s.heading })));

  it('offers what you can afford, says what is in use and what is still too dear', () => {
    const all = rows(false);
    expect(all.find((r) => r.text === 'Little palm')).toMatchObject({ action: 'away:plant' });
    expect(all.find((r) => r.text === 'Bonsai')).toMatchObject({
      note: 'Buy for 55 coins',
      action: 'buy:plant-bonsai',
    });
    const gold = all.find((r) => r.text === 'Gold cup');
    expect(gold?.action).toBeUndefined();
    expect(gold?.note).toBe('150 coins, 75 more to go');
    expect(all.find((r) => r.text.startsWith('Sea view'))?.text).toBe('Sea view (Classic office)');
    expect(shopCard(view, false).lead).toMatch(/^You have 75 coins\./);
  });

  it('lets a wall display look but not buy', () => {
    expect(rows(true).some((r) => r.action)).toBe(false);
  });

  it('switches back to an owned item', () => {
    const away = ok(useItem(base, 'plant', null));
    const v = coinView(away, false, 0);
    const palm = shopCard(v, false)
      .sections.flatMap((s) => s.rows)
      .find((r) => r.text === 'Little palm');
    expect(palm).toMatchObject({ action: 'use:plant-palm' });
  });

  it('shows a sentence when there is no ledger, and plain notes', () => {
    expect(shopCard('The demo has no coins.', false)).toMatchObject({
      title: 'Shop',
      lead: 'The demo has no coins.',
      sections: [],
    });
    expect(boughtNote('plant-palm')).toBe('Bought Little palm. It is in the office now.');
    expect(badgeLabel(1)).toBe('1 coin. Open the shop');
    expect(SHOP_ERRORS.funds).toMatch(/Not enough coins/);
  });
});
