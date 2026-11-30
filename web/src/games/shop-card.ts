/**
 * The shop card: what you have, what each upgrade costs, how coins are earned today and the
 * latest coins. Plain data for ItemCard (text only). Pure.
 */
import type { CoinView } from '../../../src/shared/coin-shop';
import { COIN_RULES } from '../../../src/shared/coin-rules';
import {
  CATEGORY_NAMES,
  SHOP_CATEGORIES,
  itemsIn,
  shopItem,
  type ShopCategory,
  type ShopItem,
} from '../../../src/shared/shop-catalog';
import {
  card,
  clockTime,
  plural,
  type CardRow,
  type CardSection,
  type ItemCardModel,
} from '../ui/item-card';

export const SHOP_TITLE = 'Shop';

/** What a failed purchase says. */
export const SHOP_ERRORS: Readonly<Record<string, string>> = {
  funds: 'Not enough coins yet. Coins come from real work.',
  owned: 'You already have that one.',
  'not-owned': 'Buy it first, then you can use it.',
  unknown: 'The shop does not sell that.',
  busy: 'Too many clicks. Wait a moment and try again.',
  offline: 'Could not reach the office. Try again.',
};

const coins = (n: number) => plural(n, 'coin');

function itemRow(it: ShopItem, v: CoinView, readOnly: boolean): CardRow {
  const where = it.fits === 'classic' ? ' (Classic office)' : '';
  const text = `${it.name}${where}`;
  if (v.using[it.category] === it.id)
    return readOnly
      ? { text, note: 'In the office' }
      : { text, note: 'In the office. Click to put it away', action: `away:${it.category}` };
  if (v.owned.includes(it.id))
    return readOnly
      ? { text, note: 'Yours' }
      : { text, note: 'Yours. Click to use it', action: `use:${it.id}` };
  const price = coins(it.price);
  if (readOnly) return { text, note: price };
  if (v.balance < it.price) return { text, note: `${price}, ${it.price - v.balance} more to go` };
  return { text, note: `Buy for ${price}`, action: `buy:${it.id}` };
}

const categorySection = (c: ShopCategory, v: CoinView, readOnly: boolean): CardSection => ({
  heading: CATEGORY_NAMES[c],
  rows: itemsIn(c).map((it) => itemRow(it, v, readOnly)),
});

function earnSection(v: CoinView): CardSection {
  return {
    heading: 'Ways to earn today',
    rows: v.sources.map((s) => ({
      text: `${s.label}: ${coins(s.coins)}`,
      note: s.today >= s.cap ? `Full for today (${s.cap})` : `${s.today} of ${s.cap} today`,
    })),
  };
}

function recentSection(v: CoinView): CardSection {
  return {
    heading: 'Latest coins',
    empty: 'None yet. Finish a task or a session to earn some.',
    rows: v.recent.slice(0, 5).map((e) => ({
      text: `+${e.coins} ${COIN_RULES[e.source].label.toLowerCase()}`,
      note: clockTime(e.at),
    })),
  };
}

/**
 * The card. `view` is the ledger, or a sentence when there is none (the demo, offline).
 * `readOnly` (a wall display) shows prices but nothing to click.
 */
export function shopCard(view: CoinView | string, readOnly: boolean): ItemCardModel {
  if (typeof view === 'string') return card(SHOP_TITLE, { lead: view });
  return card(SHOP_TITLE, {
    lead: `You have ${coins(view.balance)}. Coins come only from real work. Everything here is just for looks.`,
    sections: [
      earnSection(view),
      ...SHOP_CATEGORIES.map((c) => categorySection(c, view, readOnly)),
      recentSection(view),
    ],
  });
}

/** The note after a purchase. */
export const boughtNote = (id: string): string =>
  `Bought ${shopItem(id)?.name ?? 'it'}. It is in the office now.`;

/** The coins badge's words for screen readers and the tooltip. */
export const badgeLabel = (balance: number): string => `${coins(balance)}. Open the shop`;
