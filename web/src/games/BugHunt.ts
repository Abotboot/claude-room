import type { BugView } from '../../../src/shared/bug-hunt';
import type { CoinView } from '../../../src/shared/coin-shop';
import { LAYOUT, walkableGrid, type Point } from '../scene/layout';
import { ItemCard } from '../ui/ItemCard';
import { prefersReducedMotion } from '../ui/motion';
import { bugLabel, floorPoints, pickTarget, planBugs, spawnPoint, squashCard } from './bug-rules';
import { BugSprite } from './BugSprite';
import { fetchBugs, postShop } from './coins-api';
import type { GamesDeps } from './types';

/** How often the office is asked for new bugs (and fixes). */
export const BUGS_POLL_MS = 4_000;
/** A frame step never jumps further than this (a background tab coming back). */
const MAX_STEP_MS = 100;

export interface BugHuntDeps extends GamesDeps {
  /** A squash changed the coins: the shop badge shows the new balance. */
  readonly onCoins: (view: CoinView) => void;
}

/**
 * Bug Hunt: every real failed step is a small bug that crawls out of its agent's desk. Click
 * or tap it (or Tab to it and press Enter) to squash it; the office pays each failure once,
 * more for a golden bug whose step was fixed later. Only on the office's own computer.
 */
export class BugHunt {
  private readonly sprites = new Map<string, { s: BugSprite; button: HTMLButtonElement }>();
  /** Squashed here: kept out of the floor while the office catches up. */
  private readonly busy = new Set<string>();
  private readonly points: Point[];
  private readonly host: HTMLElement;
  private readonly buttons: HTMLElement;
  private readonly card: ItemCard;
  private cardAgent: string | null = null;
  private poll = 0;
  private frame = 0;
  private last = 0;
  private stopped = false;
  private queued = 0;

  constructor(private readonly d: BugHuntDeps) {
    this.points = floorPoints(walkableGrid(LAYOUT), LAYOUT.cell);
    this.host = document.createElement('div');
    this.host.className = 'games-host';
    this.buttons = document.createElement('div');
    this.buttons.className = 'bug-buttons';
    this.buttons.setAttribute('aria-label', 'Bugs to squash');
    this.host.append(this.buttons);
    d.stage.append(this.host);
    this.card = new ItemCard(this.host, {
      onAction: (a) => this.act(a),
      onChoice: () => {},
      onClose: () => this.card.hide(),
      picture: () => null,
    });
    void this.refresh();
    this.poll = window.setInterval(() => void this.refresh(), BUGS_POLL_MS);
    this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  /** Ids on the floor now (tests and the e2e checks read it). */
  get shown(): readonly string[] {
    return [...this.sprites.keys()];
  }

  get waiting(): number {
    return this.queued;
  }

  stop(): void {
    this.stopped = true;
    window.clearInterval(this.poll);
    cancelAnimationFrame(this.frame);
    for (const id of [...this.sprites.keys()]) this.remove(id);
    this.card.hide();
    this.host.remove();
  }

  private async refresh(): Promise<void> {
    const open = this.d.live() ? await fetchBugs() : [];
    if (this.stopped || open === null) return;
    const shown = [...this.sprites.values()].map(({ s }) => ({ id: s.bug.id, fixed: s.golden }));
    const plan = planBugs(shown, open, this.busy);
    for (const id of plan.gone) this.remove(id);
    for (const id of plan.golden) this.sprites.get(id)?.s.turnGolden();
    for (const bug of plan.spawn) this.add(bug);
    for (const { s, button } of this.sprites.values())
      button.setAttribute('aria-label', bugLabel(this.nameOf(s.bug.agent), s.golden));
    this.queued = plan.queued;
    // Squashed bugs the office no longer lists can never come back.
    for (const id of this.busy) if (!open.some((b) => b.id === id)) this.busy.delete(id);
  }

  private add(bug: BugView): void {
    const spawn = spawnPoint(LAYOUT, this.d.room(), bug.agent);
    const next = () => pickTarget(this.points, Math.random(), LAYOUT.door);
    const s = new BugSprite(
      bug,
      this.d.actors,
      spawn,
      next,
      prefersReducedMotion(),
      () => void this.squash(bug.id),
    );
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'bug-button';
    button.setAttribute('aria-label', bugLabel(this.nameOf(bug.agent), s.golden));
    button.addEventListener('click', () => void this.squash(bug.id));
    button.addEventListener('focus', () => this.placeButton(s, button));
    this.buttons.append(button);
    this.sprites.set(bug.id, { s, button });
  }

  private remove(id: string): void {
    const it = this.sprites.get(id);
    if (!it) return;
    this.sprites.delete(id);
    it.s.destroy();
    it.button.remove();
  }

  private async squash(id: string): Promise<void> {
    const it = this.sprites.get(id);
    if (!it || it.s.squashed || this.busy.has(id)) return;
    this.busy.add(id);
    it.s.squash();
    it.button.remove();
    const answer = await postShop('squash', { failure: id });
    if (this.stopped) return;
    if (answer.view) this.d.onCoins(answer.view);
    // Not counted (offline, too many): the bug comes back on the next look.
    if (answer.error && answer.error !== 'squashed') this.busy.delete(id);
    this.showCard(it.s.bug, answer.coins, answer.error);
  }

  private showCard(bug: BugView, coins: number | null, error: string | null): void {
    const name = this.nameOf(bug.agent);
    this.cardAgent = bug.agent;
    this.card.show(
      squashCard({
        bug: { ...bug, fixed: bug.fixed || this.sprites.get(bug.id)?.s.golden === true },
        coins,
        error,
        privacy: this.d.privacy(),
        hideNames: this.d.hideNames(),
        name,
        canMonitor: name !== null,
      }),
    );
  }

  private act(action: string): void {
    const agent = this.cardAgent;
    if (action !== 'monitor' || !agent) return;
    this.card.hide();
    this.d.monitor(agent);
  }

  private nameOf(agent: string | null): string | null {
    return agent ? (this.d.everyone()?.agents[agent]?.name ?? null) : null;
  }

  private tick(t: number): void {
    if (this.stopped) return;
    const dt = this.last === 0 ? 0 : Math.min(MAX_STEP_MS, t - this.last);
    this.last = t;
    for (const [id, { s, button }] of this.sprites) {
      s.tick(dt);
      if (s.done) this.remove(id);
      else if (document.activeElement === button) this.placeButton(s, button);
    }
    this.frame = requestAnimationFrame((n) => this.tick(n));
  }

  /** Puts a focused bug's button (its focus ring) over the bug on screen. */
  private placeButton(s: BugSprite, button: HTMLButtonElement): void {
    const canvas = this.d.stage.querySelector('canvas');
    if (!canvas) return;
    const p = this.d.actors.toGlobal(s.where);
    const c = canvas.getBoundingClientRect();
    const st = this.d.stage.getBoundingClientRect();
    button.style.left = `${Math.round(c.left - st.left + p.x)}px`;
    button.style.top = `${Math.round(c.top - st.top + p.y)}px`;
  }
}
