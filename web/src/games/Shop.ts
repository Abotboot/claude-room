import type { CoinView } from '../../../src/shared/coin-shop';
import { SHOP_CATEGORIES, shopItem, type ShopCategory } from '../../../src/shared/shop-catalog';
import type { Hotspot } from '../scene/hotspots';
import { ItemCard } from '../ui/ItemCard';
import { prefersReducedMotion } from '../ui/motion';
import { fetchCoins, postShop } from './coins-api';
import { COUNTER } from './shop-draw';
import { badgeLabel, boughtNote, SHOP_ERRORS, shopCard, SHOP_TITLE } from './shop-card';
import { ShopDecor } from './ShopDecor';
import type { GamesDeps } from './types';

/** How often coins are asked again while games are on. */
export const COINS_POLL_MS = 15_000;
/** Light and world are checked this often (cheap: redrawn only on a change). */
const SYNC_MS = 5_000;

export const SHOP_SPOT: Hotspot = { id: 'shop', name: 'Shop counter', kind: 'shop', rect: COUNTER };

const DEMO_TEXT =
  'The demo has no coins. In your own office, coins come from real work: finished tasks, completed sessions and fixed steps.';
const OFFLINE_TEXT = 'Could not reach the office. The shop opens again once it answers.';

const isCategory = (s: string): s is ShopCategory =>
  (SHOP_CATEGORIES as readonly string[]).includes(s);

/**
 * The shop: the counter in the office, the coins badge next to the level badge, the shop card
 * and the upgrades in use. Coins are only ever read here; the office decides every purchase.
 */
export class Shop {
  private readonly card: ItemCard;
  /** Holds the card, so stopping the games takes it out of the page. */
  private readonly host: HTMLElement;
  private readonly decor: ShopDecor;
  private readonly badge: HTMLElement | null;
  private readonly timers: number[] = [];
  private view: CoinView | null = null;
  private offline = false;
  private isOpen = false;
  private busy = false;

  constructor(private readonly d: GamesDeps) {
    this.host = document.createElement('div');
    this.host.className = 'games-host';
    d.stage.append(this.host);
    this.card = new ItemCard(this.host, {
      onAction: (a) => void this.run(a),
      onChoice: () => {},
      onClose: () => this.close(),
      picture: () => null,
    });
    this.decor = new ShopDecor(d.actors);
    this.badge = d.demo ? null : this.makeBadge();
    d.setItem('shop', SHOP_SPOT, () => this.open());
    this.sync();
    this.timers.push(window.setInterval(() => this.sync(), SYNC_MS));
    if (!d.demo) {
      void this.refresh();
      this.timers.push(window.setInterval(() => void this.refresh(), COINS_POLL_MS));
    }
  }

  open(): void {
    this.isOpen = true;
    this.render();
    if (!this.d.demo) void this.refresh();
  }

  close(): void {
    this.isOpen = false;
    this.card.hide();
  }

  stop(): void {
    for (const t of this.timers) window.clearInterval(t);
    this.timers.length = 0;
    this.close();
    this.d.setItem('shop', null, null);
    this.badge?.closest('.coins-seg')?.remove();
    this.decor.destroy();
    this.card.destroy();
    this.host.remove();
  }

  private sync(): void {
    this.decor.show({
      using: this.view?.using ?? {},
      theme: this.d.theme(),
      classic: this.d.classic(),
    });
  }

  private async refresh(): Promise<void> {
    const next = await fetchCoins();
    this.offline = next === null;
    if (next) this.setView(next);
    else this.render();
  }

  /** New coins from elsewhere (a squashed bug). */
  setView(next: CoinView): void {
    const gained = this.view !== null && next.balance > this.view.balance;
    this.view = next;
    this.renderBadge(gained);
    this.sync();
    this.render();
  }

  private render(): void {
    if (!this.isOpen) return;
    const view = this.d.demo
      ? DEMO_TEXT
      : (this.view ?? (this.offline ? OFFLINE_TEXT : 'Counting your coins…'));
    this.card.show(shopCard(view, this.d.readOnly));
  }

  private async run(action: string): Promise<void> {
    if (this.d.readOnly || this.d.demo || this.busy) return;
    const [verb, arg = ''] = action.split(':', 2) as [string, string?];
    const body =
      verb === 'buy'
        ? { item: arg }
        : verb === 'use'
          ? { category: shopItem(arg)?.category ?? '', item: arg }
          : verb === 'away' && isCategory(arg)
            ? { category: arg, item: null }
            : null;
    if (!body) return;
    this.busy = true;
    const answer = await postShop(verb === 'buy' ? 'buy' : 'use', body).finally(() => {
      this.busy = false;
    });
    if (answer.view) this.setView(answer.view);
    if (answer.error) this.d.toast(SHOP_ERRORS[answer.error] ?? SHOP_ERRORS.offline ?? '');
    else if (verb === 'buy') this.d.toast(boughtNote(arg));
  }

  private makeBadge(): HTMLElement | null {
    const level = document.getElementById('level-seg');
    if (!level?.parentElement) return null;
    const seg = document.createElement('div');
    seg.className = 'seg coins-seg';
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'coins-toggle';
    button.className = 'coins-badge';
    button.addEventListener('click', () => this.open());
    seg.append(button);
    level.after(seg);
    this.renderBadgeText(button, null);
    return button;
  }

  private renderBadge(gained: boolean): void {
    if (!this.badge || !this.view) return;
    this.renderBadgeText(this.badge, this.view.balance);
    if (!gained || prefersReducedMotion()) return;
    this.badge.classList.remove('coins-gain');
    void this.badge.offsetWidth; // restart the animation
    this.badge.classList.add('coins-gain');
  }

  private renderBadgeText(button: HTMLElement, balance: number | null): void {
    const coin = document.createElement('span');
    coin.className = 'coins-icon';
    coin.setAttribute('aria-hidden', 'true');
    const num = document.createElement('span');
    num.className = 'coins-num';
    num.textContent = balance === null ? '…' : String(balance);
    button.replaceChildren(coin, num);
    const label =
      balance === null ? `Coins. Open the ${SHOP_TITLE.toLowerCase()}` : badgeLabel(balance);
    button.setAttribute('aria-label', label);
    button.title = label;
  }
}
