import {
  DESK_ITEMS,
  PLANTS,
  PLANT_SPOTS,
  RUGS,
  SEASONS,
  hasEmployeeFrame,
  holidayFor,
  officeLayers,
  seasonFor,
  type Holiday,
  type HolidayChoice,
  type WallItem,
  upgradesFor,
  parseLook,
  type DeskItem,
  type OfficeLook,
  type Plant,
  type PlantSpot,
  type Rug,
  type Theme,
  type SeasonChoice,
  type Season,
} from '../scene/office-look';
import {
  emptyProgress,
  isUnlocked,
  unlockFor,
  type Progress,
  type UnlockKind,
} from '../../../src/shared/achievements';

const LOOK_KEY = 'claude-room.office';
const SEASON_KEY = 'claude-room.season';
/** Before seasons there was only a winter switch: on/off/auto. */
const OLD_WINTER_KEY = 'claude-room.winter';
const HOLIDAY_KEY = 'claude-room.holidays';
const POSTERS_KEY = 'claude-room.posters';
const EMPLOYEE_KEY = 'claude-room.employee';

const isSeasonChoice = (v: string | null): v is SeasonChoice =>
  v === 'auto' || v === 'off' || SEASONS.includes(v as never);

function loadSeason(): SeasonChoice {
  const v = read(SEASON_KEY);
  if (isSeasonChoice(v)) return v;
  const old = read(OLD_WINTER_KEY);
  return old === 'on' ? 'winter' : old === 'off' ? 'off' : 'auto';
}
const RECHECK_MS = 60 * 60 * 1000;
const REBUILD_DELAY_MS = 1_000;

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private window: the look still applies for this visit.
  }
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const SPOT_LABEL: Record<PlantSpot, string> = {
  'left-upper': 'Left, top',
  'left-lower': 'Left, bottom',
  right: 'Right',
};

function select<T extends string>(
  id: string,
  values: readonly T[],
  label: (v: T) => string,
  current: T,
  onChange: (v: T) => void,
  locked: (v: T) => string | null = () => null,
): HTMLSelectElement {
  const s = document.createElement('select');
  s.id = id;
  for (const v of values) {
    const o = document.createElement('option');
    o.value = v;
    // An item already in use stays pickable, even if it is locked now.
    const lock = v === current ? null : locked(v);
    o.textContent = lock ? `${label(v)} (unlock: ${lock})` : label(v);
    o.disabled = lock !== null;
    s.append(o);
  }
  s.value = current;
  s.addEventListener('change', () => onChange(s.value as T));
  return s;
}

function labelled(text: string, field: HTMLSelectElement): HTMLElement {
  const wrap = document.createElement('label');
  wrap.htmlFor = field.id;
  wrap.textContent = text;
  wrap.append(field);
  return wrap;
}

/**
 * Office part of the settings panel: rug, floor plants, desk items and season decorations.
 * It also paints what the office earned (upgrades), what is happening (party, pizza) and
 * how busy the desks are (clutter). The image is rebuilt only when the layers change.
 * Saved in this browser; `apply` gets the kit layers to paint over the background.
 */
export class OfficeSettings {
  private look: OfficeLook = parseLook(read(LOOK_KEY));
  private season: SeasonChoice = loadSeason();
  private holidays: HolidayChoice = read(HOLIDAY_KEY) === 'off' ? 'off' : 'auto';
  private posters = read(POSTERS_KEY) !== 'off';
  private employee = read(EMPLOYEE_KEY) !== 'off';
  /** `?holiday=halloween` etc.: shows that holiday now, for screenshots. */
  forcedHoliday: Holiday | null = null;
  /** Tells the scene whether the employee-of-the-month frame is on the wall. */
  onFrame: (framed: boolean) => void = () => {};
  private progress: Progress = emptyProgress();
  private clutter: readonly string[] = [];
  private readonly events = new Map<string, number>();
  private shown = '';
  private pending = 0;
  private theme: Theme;
  private earned: readonly string[] = [];

  /** `firstTheme`: the time of day the page opens on, so the first picture is the right one. */
  constructor(
    private readonly apply: (theme: Theme, layers: string[]) => void,
    firstTheme: Theme = 'evening',
  ) {
    this.theme = firstTheme;
    this.buildForm();
    this.bindSeason();
    // Seasons and events start and end on their own, even if the page stays open for days.
    setInterval(() => this.render(), RECHECK_MS);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.render();
    });
  }

  /** Achievements unlock rugs, plants and desk items; rebuild the choices when that changes. */
  setEarned(earned: readonly string[]): void {
    if (earned.length === this.earned.length) return;
    this.earned = earned;
    this.buildForm();
  }

  /** The achievement title that still has to unlock this item, else null. */
  private lockFor(kind: UnlockKind, item: string): string | null {
    return isUnlocked(kind, item, this.earned) ? null : (unlockFor(kind, item)?.title ?? 'later');
  }

  /** Achievement progress: unlocks and office upgrades. */
  setProgress(p: Progress): void {
    this.progress = p;
    this.setEarned(p.earned);
    this.render();
  }

  get currentClutter(): readonly string[] {
    return this.clutter;
  }

  /** Desk clutter from the live room (papers for open tasks, mugs for long sessions). */
  setClutter(clutter: readonly string[]): void {
    if (clutter.join() === this.clutter.join()) return;
    this.clutter = clutter;
    this.render();
  }

  /** A rare event's decoration (party, pizza box) for a while. */
  showEvent(name: string, ms: number): void {
    this.events.set(name, Date.now() + ms);
    this.render();
    setTimeout(() => this.render(), ms + 50);
  }

  setTheme(theme: Theme): void {
    this.theme = theme;
    this.render();
  }

  private render(): void {
    const now = Date.now();
    for (const [name, until] of this.events) if (until <= now) this.events.delete(name);
    const layers = officeLayers(this.theme, this.look, {
      season: seasonFor(this.season, new Date(now)),
      upgrades: upgradesFor(this.progress),
      events: [...this.events.keys()].sort(),
      clutter: this.clutter,
      wall: this.wall(),
      holiday: this.forcedHoliday ?? holidayFor(this.holidays, new Date(now)),
    });
    const key = `${this.theme}|${layers.join(',')}`;
    // A change that flips back within the batching delay cancels the pending rebuild too.
    window.clearTimeout(this.pending);
    if (key === this.shown) return;
    // Rebuilding the office image costs a few frames: never while hidden, and clutter or event
    // changes are batched so a busy room rebuilds at most about once a second.
    const theme = this.theme;
    const run = () => {
      if (document.hidden) return;
      this.shown = key;
      this.apply(theme, layers);
      this.onFrame(hasEmployeeFrame(layers));
    };
    if (this.shown === '' || this.shown.split('|')[0] !== theme) run();
    else this.pending = window.setTimeout(run, REBUILD_DELAY_MS);
  }

  /** The season shown now (auto by date, or the one picked). */
  get currentSeason(): Season | null {
    return seasonFor(this.season, new Date());
  }

  /** Whether the posters are up (the item cards' poster picker). */
  get postersOn(): boolean {
    return this.posters;
  }

  setPosters(on: boolean): void {
    this.posters = on;
    write(POSTERS_KEY, on ? 'on' : 'off');
    const select = document.getElementById('office-posters') as HTMLSelectElement | null;
    if (select) select.value = on ? 'on' : 'off';
    this.render();
  }

  plantAt(spot: PlantSpot): Plant {
    return this.look.plants[spot];
  }

  /** A plant picked on its card; locked plants are refused, like in the settings form. */
  setPlant(spot: PlantSpot, plant: Plant): void {
    if (plant !== this.look.plants[spot] && this.lockFor('plant', plant) !== null) return;
    this.update({ ...this.look, plants: { ...this.look.plants, [spot]: plant } });
    this.buildForm();
  }

  private wall(): WallItem[] {
    return [
      ...(this.employee ? (['employee-of-the-month'] as const) : []),
      ...(this.posters ? (['poster-1', 'poster-2', 'poster-3'] as const) : []),
    ];
  }

  private update(look: OfficeLook): void {
    this.look = look;
    write(LOOK_KEY, JSON.stringify(look));
    this.render();
  }

  private buildForm(): void {
    document.getElementById('office-rug')?.replaceWith(
      select<Rug>(
        'office-rug',
        RUGS,
        cap,
        this.look.rug,
        (v) => this.update({ ...this.look, rug: v }),
        (v) => this.lockFor('rug', v),
      ),
    );
    document.getElementById('office-plants')?.replaceChildren(
      ...PLANT_SPOTS.map((spot) =>
        labelled(
          SPOT_LABEL[spot],
          select<Plant>(
            `office-plant-${spot}`,
            PLANTS,
            cap,
            this.look.plants[spot],
            (v) => this.update({ ...this.look, plants: { ...this.look.plants, [spot]: v } }),
            (v) => this.lockFor('plant', v),
          ),
        ),
      ),
    );
    document.getElementById('office-desks')?.replaceChildren(
      ...this.look.desks.map((item, i) =>
        labelled(
          `Desk ${i + 1}`,
          select<DeskItem>(
            `office-desk-${i + 1}`,
            DESK_ITEMS,
            cap,
            item,
            (v) =>
              this.update({
                ...this.look,
                desks: this.look.desks.map((d, j) => (j === i ? v : d)),
              }),
            (v) => this.lockFor('desk', v),
          ),
        ),
      ),
    );
  }

  private bindSeason(): void {
    this.bind('office-season', this.season, (v) => {
      this.season = isSeasonChoice(v) ? v : 'auto';
      write(SEASON_KEY, this.season);
    });
    this.bind('office-holidays', this.holidays, (v) => {
      this.holidays = v === 'off' ? 'off' : 'auto';
      write(HOLIDAY_KEY, this.holidays);
    });
    this.bind('office-posters', this.posters ? 'on' : 'off', (v) => {
      this.posters = v !== 'off';
      write(POSTERS_KEY, v);
    });
    this.bind('office-employee', this.employee ? 'on' : 'off', (v) => {
      this.employee = v !== 'off';
      write(EMPLOYEE_KEY, v);
    });
  }

  private bind(id: string, value: string, onChange: (v: string) => void): void {
    const select = document.getElementById(id) as HTMLSelectElement | null;
    if (!select) return;
    select.value = value;
    select.addEventListener('change', () => {
      onChange(select.value);
      this.render();
    });
  }
}
