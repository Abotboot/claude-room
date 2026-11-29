/**
 * The office's look: time of day, winter decorations and the customisation patches from the
 * Claude Design background kit (web/public/assets/kit). Pure: no DOM, no Pixi.
 */
import { z } from 'zod';
import type { Progress } from '../../../src/shared/achievements';
import type { Agent } from '../../../src/shared/state';

export const THEMES = ['morning', 'day', 'evening', 'night'] as const;
export type Theme = (typeof THEMES)[number];

export const RUGS = ['plum', 'terracotta', 'sage', 'navy'] as const;
export const PLANT_SPOTS = ['left-upper', 'left-lower', 'right'] as const;
export const PLANTS = ['default', 'fern', 'cactus', 'monstera'] as const;
export const DESK_ITEMS = ['default', 'mug', 'plant', 'figurine', 'photo'] as const;
export const DESKS = 6;
export const WINTER = ['winter-pine', 'string-lights', 'door-wreath', 'window-snow'] as const;
export const AUTUMN = ['autumn-leaves', 'scarf-coat-rack', 'pumpkin'] as const;
export const SPRING = ['blossom-branch', 'birds', 'flower-pots'] as const;
export const SUMMER = ['desk-fan', 'sunshade', 'ice-cream-cart'] as const;
/** Kept for older callers: the winter overlays. */
export const SEASONAL = WINTER;
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];
const SEASON_LAYERS: Readonly<Record<Season, readonly string[]>> = {
  spring: SPRING,
  summer: SUMMER,
  autumn: AUTUMN,
  winter: WINTER,
};
export const HOLIDAYS = ['new-year', 'valentines', 'halloween', 'diwali'] as const;
export type Holiday = (typeof HOLIDAYS)[number];
export type HolidayChoice = 'auto' | 'off';
export const WALL_ITEMS = ['employee-of-the-month', 'poster-1', 'poster-2', 'poster-3'] as const;
export type WallItem = (typeof WALL_ITEMS)[number];
export type SeasonChoice = 'auto' | Season | 'off';
export type Upgrade = 'trophy-shelf' | 'bookshelf-big' | 'coffee-machine-deluxe' | 'plant-boss-big';
export type OfficeEvent = 'party' | 'pizza-box';

export type Rug = (typeof RUGS)[number];
export type PlantSpot = (typeof PLANT_SPOTS)[number];
export type Plant = (typeof PLANTS)[number];
export type DeskItem = (typeof DESK_ITEMS)[number];
export type WinterChoice = 'auto' | 'on' | 'off';

export interface OfficeLook {
  readonly rug: Rug;
  readonly plants: Readonly<Record<PlantSpot, Plant>>;
  readonly desks: readonly DeskItem[];
}

/** Plum rug, the painted plants and desk items: the office as the backgrounds show it. */
export const DEFAULT_LOOK: OfficeLook = {
  rug: 'plum',
  plants: { 'left-upper': 'default', 'left-lower': 'default', right: 'default' },
  desks: Array.from({ length: DESKS }, () => 'default' as const),
};

/** 6–10 morning, 10–17 day, 17–20 evening, 20–6 night. */
export function autoTheme(d: Date): Theme {
  const h = d.getHours();
  if (h >= 6 && h < 10) return 'morning';
  if (h >= 10 && h < 17) return 'day';
  if (h >= 17 && h < 20) return 'evening';
  return 'night';
}

/** 1 December to 6 January. */
export const isWinter = (d: Date): boolean =>
  d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);

export const wantWinter = (choice: WinterChoice, d: Date): boolean =>
  choice === 'on' || (choice === 'auto' && isWinter(d));

/**
 * Spring 1 Mar – 31 May, summer 1 Jun – 21 Sep, autumn 22 Sep – 30 Nov, winter 1 Dec – 6 Jan
 * (the rest of January and February stay plain), unless a season (or off) is picked.
 */
export function seasonFor(choice: SeasonChoice, d: Date): Season | null {
  if (choice === 'off') return null;
  if (choice !== 'auto') return choice;
  if (isWinter(d)) return 'winter';
  const m = d.getMonth();
  if (m >= 2 && m <= 4) return 'spring';
  if (m >= 5 && (m < 8 || (m === 8 && d.getDate() < 22))) return 'summer';
  return m === 8 || m === 9 || m === 10 ? 'autumn' : null;
}

/**
 * Diwali (Lakshmi Puja) follows the lunar calendar: [month (0-based), day] per year, New Delhi
 * dates from Drik Panchang. The ±2 day window absorbs local differences of a day.
 */
const DIWALI: Readonly<Record<number, readonly [number, number]>> = {
  2025: [9, 21],
  2026: [10, 8],
  2027: [9, 29],
  2028: [9, 17],
  2029: [10, 5],
  2030: [9, 26],
  2031: [10, 14],
  2032: [10, 2],
  2033: [9, 22],
  2034: [10, 10],
  2035: [9, 30],
  2036: [9, 18],
};
const DAY_MS = 24 * 60 * 60_000;

function nearDiwali(d: Date): boolean {
  const date = DIWALI[d.getFullYear()];
  if (!date) return false;
  const day = new Date(d.getFullYear(), date[0], date[1], 12).getTime();
  return Math.abs(new Date(d).setHours(12, 0, 0, 0) - day) <= 2.5 * DAY_MS;
}

/** New Year 31 Dec – 2 Jan, Valentine's 10–14 Feb, Diwali ±2 days, Halloween 25–31 Oct. */
export function holidayFor(choice: HolidayChoice, d: Date): Holiday | null {
  if (choice === 'off') return null;
  const m = d.getMonth();
  const day = d.getDate();
  if ((m === 11 && day === 31) || (m === 0 && day <= 2)) return 'new-year';
  if (m === 1 && day >= 10 && day <= 14) return 'valentines';
  // Diwali moves and lasts a few days; when it falls in Halloween week it comes first.
  if (nearDiwali(d)) return 'diwali';
  return m === 9 && day >= 25 ? 'halloween' : null;
}

/** The office grows with real work; upgrades are never chosen, only earned. */
export function upgradesFor(p: Progress): Upgrade[] {
  const out: Upgrade[] = [];
  if (p.earned.length >= 3) out.push('trophy-shelf');
  if (p.totals.testsPassed >= 500) out.push('bookshelf-big');
  if (p.totals.tools >= 2_000) out.push('coffee-machine-deluxe');
  if (p.days >= 7) out.push('plant-boss-big');
  return out;
}

const OPEN_FEW = 3;
const OPEN_MANY = 6;
const LONG_SESSION_MS = 2 * 60 * 60_000;

/** Desk clutter: papers pile up with open tasks, mugs on long sessions. Finishing clears it. */
export function clutterFor(
  agents: readonly Pick<Agent, 'deskIndex' | 'todos' | 'createdAt' | 'status'>[],
  now: number,
  /** Last result: a pile stays until the count drops one below where it appeared (no flicker). */
  prev: readonly string[] = [],
): string[] {
  const out: string[] = [];
  const had = new Set(prev);
  for (const a of agents) {
    if (a.deskIndex < 0 || a.deskIndex >= DESKS || a.status === 'leaving') continue;
    const desk = `desk${a.deskIndex + 1}`;
    const open = a.todos.filter((t) => t.status !== 'completed').length;
    const big = had.has(`${desk}-papers-2`) ? OPEN_MANY - 1 : OPEN_MANY;
    const small =
      had.has(`${desk}-papers-1`) || had.has(`${desk}-papers-2`) ? OPEN_FEW - 1 : OPEN_FEW;
    if (open >= big) out.push(`${desk}-papers-2`);
    else if (open >= small) out.push(`${desk}-papers-1`);
    if (now - a.createdAt >= LONG_SESSION_MS) out.push(`${desk}-mugs`);
  }
  return out.sort();
}

export interface Decor {
  readonly season: Season | null;
  readonly upgrades: readonly string[];
  readonly events: readonly string[];
  readonly clutter: readonly string[];
  /** Posters and the employee-of-the-month frame the viewer put up. */
  readonly wall?: readonly WallItem[];
  readonly holiday?: Holiday | null;
}

/** Wall items a New Year banner hangs over. */
const UNDER_BANNER = new Set(['employee-of-the-month', 'trophy-shelf', 'poster-1', 'poster-3']);

/**
 * Every layer over the background in the kit's order: patches, upgrades, events, clutter,
 * wall, seasonal, holiday. Pieces that would overlap give way (the kit's conflicts list):
 * the employee frame hangs where the trophy shelf would, the deluxe coffee machine keeps its
 * wall from poster 2, Halloween brings its own pumpkin, a party owns the top of the wall and
 * the New Year banner covers the frame, the shelf and posters 1 and 3.
 */
export function officeLayers(theme: Theme, look: OfficeLook, decor: Decor): string[] {
  const party = decor.events.includes('party');
  const holiday = party ? null : (decor.holiday ?? null);
  const banner = holiday === 'new-year';
  const wall = WALL_ITEMS.filter((w) => decor.wall?.includes(w)).filter(
    (w) =>
      !(banner && UNDER_BANNER.has(w)) &&
      !(w === 'poster-2' && decor.upgrades.includes('coffee-machine-deluxe')),
  );
  const upgrades = decor.upgrades.filter(
    (u) => u !== 'trophy-shelf' || (!banner && !decor.wall?.includes('employee-of-the-month')),
  );
  const season = decor.season ? SEASON_LAYERS[decor.season] : [];
  const seasonal = season.filter(
    (s) => holiday !== 'halloween' || (s !== 'pumpkin' && s !== 'blossom-branch'),
  );
  return [
    ...layerFiles(theme, look, false),
    ...upgrades.map((u) => `kit/upgrades/${theme}/${u}.png`),
    ...decor.events.map((e) => `kit/events/${theme}/${e}.png`),
    ...decor.clutter.map((c) => `kit/clutter/${theme}/${c}.png`),
    ...wall.map((w) => `kit/wall/${theme}/${w}.png`),
    ...seasonal.map((s) => `kit/seasonal/${theme}/${s}.png`),
    ...(holiday ? [`kit/holidays/${theme}/${holiday}.png`] : []),
  ];
}

/** Where the employee-of-the-month portrait goes (room pixels): one 32×48 frame. */
export const PORTRAIT_SLOT = { x: 446, y: 20, w: 32, h: 48 } as const;

/** Whether these layers hang the employee-of-the-month frame (so the portrait shows). */
export const hasEmployeeFrame = (layers: readonly string[]): boolean =>
  layers.some((l) => l.endsWith('/employee-of-the-month.png'));

/** Image layers on top of the background, bottom first: patches, then winter overlays. */
export function layerFiles(theme: Theme, look: OfficeLook, winter: boolean): string[] {
  const patch = (name: string) => `kit/custom/${theme}/${name}.png`;
  const files: string[] = [];
  if (look.rug !== 'plum') files.push(patch(`rug-${look.rug}`));
  for (const spot of PLANT_SPOTS) {
    const plant = look.plants[spot];
    if (plant !== 'default') files.push(patch(`plant-${spot}-${plant}`));
  }
  look.desks.forEach((item, i) => {
    if (item !== 'default') files.push(patch(`desk${i + 1}-${item}`));
  });
  if (winter) for (const s of WINTER) files.push(`kit/seasonal/${theme}/${s}.png`);
  return files;
}

const LookSchema = z.object({
  rug: z.enum(RUGS).catch('plum'),
  plants: z
    .object({
      'left-upper': z.enum(PLANTS).catch('default'),
      'left-lower': z.enum(PLANTS).catch('default'),
      right: z.enum(PLANTS).catch('default'),
    })
    .catch(DEFAULT_LOOK.plants),
  desks: z
    .array(z.enum(DESK_ITEMS))
    .length(DESKS)
    .catch([...DEFAULT_LOOK.desks]),
});

/** A saved look (JSON from storage). Anything missing or invalid falls back to the default. */
export function parseLook(raw: string | null): OfficeLook {
  if (raw === null) return DEFAULT_LOOK;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return DEFAULT_LOOK;
    return LookSchema.parse({ ...DEFAULT_LOOK, ...value });
  } catch {
    return DEFAULT_LOOK;
  }
}
