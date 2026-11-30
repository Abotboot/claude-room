import type { Progress } from '../../../src/shared/achievements';
import type { PendingApproval } from '../../../src/shared/approvals';
import { startOfDay } from '../../../src/shared/day-stats';
import type { RoomState } from '../../../src/shared/state';
import { menuItems, menuLabel, type Hotspot } from '../scene/hotspots';
import type { Plant, PlantSpot, Season, Theme } from '../scene/office-look';
import { loadHistory } from '../replay/history';
import { daySummary, namedDay, type DaySummary } from './day-summary';
import { card, type ItemCardModel } from './item-card';
import { ItemCard } from './ItemCard';
import {
  bookshelfCard,
  bossCard,
  couchCard,
  employeeCard,
  plantCard,
  posterCard,
  trophyCard,
  whiteboardCard,
  type EmployeeInfo,
} from './item-cards-room';
import { clockCard, coffeeCard, doorCard, windowCard, type Today } from './item-cards-time';
import { githubRackCard, mailTrayCard, type GithubWhere } from './item-cards-github';
import type { GithubView } from '../../../src/shared/github';
import type { WorkflowBoard } from '../../../src/shared/workflows';
import { workflowCard } from './item-cards-workflow';

/** What the item cards read from the page. Everything is already privacy-filtered. */
export interface ItemsView {
  readonly state: () => RoomState | null;
  readonly approvals: () => readonly PendingApproval[];
  readonly privacy: () => boolean;
  readonly hideNames: () => boolean;
  /** Kiosk and phone: cards only show, they never change anything. */
  readonly readOnly: boolean;
  /** Why this page has no event history (phones, the demo), or null when it has. */
  readonly noHistory: string | null;
  readonly lighting: () => Theme | 'auto';
  readonly theme: () => Theme;
  readonly raining: () => boolean;
  readonly season: () => Season | null;
  readonly focus: () => boolean;
  readonly wander: () => boolean;
  readonly cost: () => string | null;
  readonly progress: () => Progress;
  readonly posters: () => boolean;
  readonly plant: (spot: PlantSpot) => Plant;
  readonly picture: (kind: 'window') => HTMLElement | null;
  readonly escBlocked: () => boolean;
  /** GitHub in the office: the latest feed (null until one arrives). */
  readonly github: () => GithubView | null;
  /** Phones and the demo never get GitHub data. */
  readonly githubWhere: GithubWhere;
  /** Helper runs on show now (none on phones). */
  readonly workflows: () => readonly WorkflowBoard[];
}

/** What the cards' buttons and pickers do. */
export interface ItemsActions {
  readonly opened: () => void;
  readonly select: (agentId: string) => void;
  readonly review: () => void;
  readonly paper: (weeksBack: number) => void;
  readonly replay: () => void;
  readonly stats: () => void;
  readonly setPosters: (on: boolean) => void;
  readonly setPlant: (spot: PlantSpot, plant: Plant) => void;
}

export const TODAY_TTL_MS = 60_000;
const LOADING = 'Loading…';
const TODAY_KINDS = new Set<Hotspot['kind']>(['clock', 'door', 'coffee']);

/** Whether this item's card shows today's history. */
export const needsToday = (kind: Hotspot['kind']): boolean => TODAY_KINDS.has(kind);

/** Whether today's history, fetched at `at` (or never), should be fetched again. */
export const todayStale = (at: number | null, now: number): boolean =>
  at === null || now - at > TODAY_TTL_MS;
const PLANT_VALUES = new Set<string>(['default', 'fern', 'cactus', 'monstera']);

/**
 * The clickable office: opens an item's card from the canvas or the "Office items" menu,
 * fills it from the page's data and keeps it fresh while it is open.
 */
export class OfficeItems {
  private readonly card: ItemCard;
  private current: Hotspot | null = null;
  private listed: readonly Hotspot[] = [];
  /** Today as fetched: names are hidden only when a card is built, so the cache never leaks. */
  private today: { at: number; value: DaySummary | string } | null = null;
  private todayLoading = false;
  private employee: EmployeeInfo = LOADING;
  private seq = 0;
  /** Opens items whose card lives elsewhere (the games add-on); true when it did. */
  external: ((spot: Hotspot) => boolean) | null = null;

  constructor(
    host: HTMLElement,
    private readonly view: ItemsView,
    private readonly act: ItemsActions,
    private readonly menu: ItemsMenu | null,
  ) {
    this.card = new ItemCard(
      host,
      {
        onAction: (a) => this.run(a),
        onChoice: (id, v) => this.choose(id, v),
        onClose: () => this.close(),
        picture: view.picture,
      },
      view.escBlocked,
    );
    menu?.onPick((spot) => this.open(spot));
  }

  get openId(): string | null {
    return this.current?.id ?? null;
  }

  /** One entry per item, as the Items menu lists them (the command palette offers these). */
  get list(): readonly Hotspot[] {
    return this.listed;
  }

  setSpots(spots: readonly Hotspot[]): void {
    this.listed = menuItems(spots);
    this.menu?.render(this.listed);
    // An item that left the room closes its card; taking the posters down keeps their picker
    // open, so they can go straight back up.
    const gone = this.current && !spots.some((s) => s.id === this.current?.id);
    if (gone && this.current?.kind !== 'poster') this.close();
  }

  open(spot: Hotspot): void {
    if (this.external?.(spot)) {
      this.close();
      this.act.opened();
      return;
    }
    this.current = spot;
    this.act.opened();
    this.load(spot);
    this.refresh();
  }

  close(): void {
    this.current = null;
    this.card.hide();
  }

  /** Rebuild the open card from the latest data (unchanged cards are not redrawn). */
  refresh(): void {
    if (!this.current) return;
    // An open clock, door or coffee card keeps up with the day, not just its first fetch.
    if (needsToday(this.current.kind)) this.fetchToday();
    this.card.show(this.model(this.current));
  }

  private model(spot: Hotspot): ItemCardModel {
    const v = this.view;
    const now = Date.now();
    const today = this.todayValue();
    switch (spot.kind) {
      case 'clock':
        return clockCard({ now, today, lighting: v.lighting() });
      case 'window':
        return windowCard({
          theme: v.theme(),
          raining: v.raining(),
          season: v.season(),
          focus: v.focus(),
        });
      case 'coffee':
        return coffeeCard({
          now,
          state: v.state(),
          today,
          costUsd: v.cost(),
          privacy: v.privacy(),
          wander: v.wander(),
        });
      case 'door':
        return doorCard(today);
      case 'whiteboard':
        return whiteboardCard(v.state(), v.readOnly);
      case 'boss-desk':
        return bossCard({ now, state: v.state(), approvals: v.approvals(), readOnly: v.readOnly });
      case 'couch':
        return couchCard(v.state(), now, v.wander());
      case 'employee':
        return employeeCard(v.noHistory ?? this.employee, v.hideNames());
      case 'bookshelf':
        return bookshelfCard({ now, history: v.noHistory, readOnly: v.readOnly });
      case 'trophies':
        return trophyCard(v.progress(), v.readOnly);
      case 'poster':
        return posterCard(v.posters(), v.readOnly);
      case 'github-rack':
      case 'mail-tray': {
        const input = { view: v.github(), where: v.githubWhere, privacy: v.privacy() };
        return spot.kind === 'github-rack' ? githubRackCard(input) : mailTrayCard(input);
      }
      case 'workflow':
        return workflowCard({
          boards: v.workflows(),
          now,
          state: v.state(),
          privacy: v.privacy(),
          hideNames: v.hideNames(),
          readOnly: v.readOnly,
        });
      case 'shop':
      case 'arcade':
      case 'puzzle':
        return card(spot.name);
      case 'plant': {
        const where = spot.spot ?? 'right';
        return plantCard({
          spot: where,
          plant: v.plant(where),
          earned: v.progress().earned,
          readOnly: v.readOnly,
        });
      }
    }
  }

  private todayValue(): Today {
    if (this.view.noHistory) return this.view.noHistory;
    const value = this.today?.value ?? LOADING;
    // Privacy and Hide names are read now, not when the history was fetched.
    return typeof value === 'string' ? value : namedDay(value, this.view.hideNames());
  }

  /** Fetches what a card needs from the server: today's history, the employee of the month. */
  private load(spot: Hotspot): void {
    if (this.view.noHistory) return;
    const seq = ++this.seq;
    if (needsToday(spot.kind)) this.fetchToday();
    if (spot.kind === 'employee') void this.loadEmployee(seq);
  }

  /** Fetches today's history when it is old, one request at a time. */
  private fetchToday(): void {
    if (this.view.noHistory || this.todayLoading) return;
    if (!todayStale(this.today?.at ?? null, Date.now())) return;
    this.todayLoading = true;
    void this.loadToday().finally(() => {
      this.todayLoading = false;
      this.refresh();
    });
  }

  private async loadToday(): Promise<void> {
    const now = Date.now();
    try {
      this.today = { at: now, value: daySummary(await loadHistory(startOfDay(now), now)) };
    } catch (err) {
      this.today = { at: now, value: (err as Error).message || 'Could not load today' };
    }
  }

  private async loadEmployee(seq: number): Promise<void> {
    try {
      const res = await fetch('/api/employee');
      const body = (res.ok ? await res.json() : null) as {
        project?: unknown;
        tools?: unknown;
      } | null;
      this.employee =
        body && (typeof body.project === 'string' || body.project === null)
          ? { project: body.project, tools: typeof body.tools === 'number' ? body.tools : 0 }
          : 'History is off, so there is no employee of the month.';
    } catch {
      this.employee = 'Could not reach the office.';
    }
    if (seq === this.seq) this.refresh();
  }

  private run(action: string): void {
    if (this.view.readOnly) return;
    const [verb, arg = ''] = action.split(':', 2) as [string, string?];
    if (verb === 'select') this.act.select(arg);
    else if (verb === 'review') this.act.review();
    else if (verb === 'paper') this.act.paper(Number(arg) || 0);
    else if (verb === 'replay') {
      this.close();
      this.act.replay();
    } else if (verb === 'stats') this.act.stats();
  }

  private choose(id: string, value: string): void {
    if (this.view.readOnly) return;
    if (id === 'posters') this.act.setPosters(value === 'on');
    const [kind, spot] = id.split(':', 2);
    if (kind === 'plant' && spot && PLANT_VALUES.has(value))
      this.act.setPlant(spot as PlantSpot, value as Plant);
    this.refresh();
  }
}

/** The keyboard and screen-reader way in: a list of every item, each opening its card. */
export class ItemsMenu {
  private pick: (spot: Hotspot) => void = () => {};

  constructor(
    private readonly toggle: HTMLButtonElement,
    private readonly panel: HTMLElement,
  ) {
    toggle.addEventListener('click', () =>
      this.setOpen(toggle.getAttribute('aria-expanded') !== 'true'),
    );
    panel.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      this.setOpen(false);
      toggle.focus();
    });
  }

  onPick(f: (spot: Hotspot) => void): void {
    this.pick = f;
  }

  render(items: readonly Hotspot[]): void {
    const list = document.createElement('ul');
    list.className = 'items-list';
    for (const spot of items) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'items-entry';
      b.textContent = menuLabel(spot);
      b.addEventListener('click', () => {
        this.setOpen(false);
        // Closing the card brings focus back to the menu button, not a hidden entry.
        this.toggle.focus();
        this.pick(spot);
      });
      li.append(b);
      list.append(li);
    }
    this.panel.replaceChildren(list);
  }

  private setOpen(open: boolean): void {
    this.panel.hidden = !open;
    this.toggle.setAttribute('aria-expanded', String(open));
    if (open) this.panel.querySelector('button')?.focus();
  }
}
