import {
  DESK_ITEMS,
  PLANTS,
  PLANT_SPOTS,
  RUGS,
  layerFiles,
  parseLook,
  wantWinter,
  type DeskItem,
  type OfficeLook,
  type Plant,
  type PlantSpot,
  type Rug,
  type Theme,
  type WinterChoice,
} from '../scene/office-look';

const LOOK_KEY = 'claude-room.office';
const WINTER_KEY = 'claude-room.winter';
const RECHECK_MS = 60 * 60 * 1000;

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
): HTMLSelectElement {
  const s = document.createElement('select');
  s.id = id;
  for (const v of values) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = label(v);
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
 * Office part of the settings panel: rug, floor plants, desk items and winter decorations.
 * Saved in this browser; `apply` gets the kit layers to paint over the background.
 */
export class OfficeSettings {
  private look: OfficeLook = parseLook(read(LOOK_KEY));
  private winter: WinterChoice = ((): WinterChoice => {
    const v = read(WINTER_KEY);
    return v === 'on' || v === 'off' ? v : 'auto';
  })();
  private theme: Theme = 'evening';

  constructor(private readonly apply: (theme: Theme, layers: string[]) => void) {
    this.buildForm();
    // Winter starts and ends on its own, even if the page stays open for days.
    setInterval(() => this.render(), RECHECK_MS);
  }

  setTheme(theme: Theme): void {
    this.theme = theme;
    this.render();
  }

  private render(): void {
    this.apply(this.theme, layerFiles(this.theme, this.look, wantWinter(this.winter, new Date())));
  }

  private update(look: OfficeLook): void {
    this.look = look;
    write(LOOK_KEY, JSON.stringify(look));
    this.render();
  }

  private buildForm(): void {
    const rug = document.getElementById('office-rug');
    rug?.replaceWith(
      select<Rug>('office-rug', RUGS, cap, this.look.rug, (v) =>
        this.update({ ...this.look, rug: v }),
      ),
    );
    document.getElementById('office-plants')?.replaceChildren(
      ...PLANT_SPOTS.map((spot) =>
        labelled(
          SPOT_LABEL[spot],
          select<Plant>(`office-plant-${spot}`, PLANTS, cap, this.look.plants[spot], (v) =>
            this.update({ ...this.look, plants: { ...this.look.plants, [spot]: v } }),
          ),
        ),
      ),
    );
    document.getElementById('office-desks')?.replaceChildren(
      ...this.look.desks.map((item, i) =>
        labelled(
          `Desk ${i + 1}`,
          select<DeskItem>(`office-desk-${i + 1}`, DESK_ITEMS, cap, item, (v) =>
            this.update({ ...this.look, desks: this.look.desks.map((d, j) => (j === i ? v : d)) }),
          ),
        ),
      ),
    );
    const winter = document.getElementById('office-winter') as HTMLSelectElement | null;
    if (!winter) return;
    winter.value = this.winter;
    winter.addEventListener('change', () => {
      this.winter = winter.value === 'on' || winter.value === 'off' ? winter.value : 'auto';
      write(WINTER_KEY, this.winter);
      this.render();
    });
  }
}
