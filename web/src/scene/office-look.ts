/**
 * The office's look: time of day, winter decorations and the customisation patches from the
 * Claude Design background kit (web/public/assets/kit). Pure: no DOM, no Pixi.
 */
import { z } from 'zod';

export const THEMES = ['morning', 'day', 'evening', 'night'] as const;
export type Theme = (typeof THEMES)[number];

export const RUGS = ['plum', 'terracotta', 'sage', 'navy'] as const;
export const PLANT_SPOTS = ['left-upper', 'left-lower', 'right'] as const;
export const PLANTS = ['default', 'fern', 'cactus', 'monstera'] as const;
export const DESK_ITEMS = ['default', 'mug', 'plant', 'figurine', 'photo'] as const;
export const DESKS = 6;
export const SEASONAL = ['winter-pine', 'string-lights', 'door-wreath', 'window-snow'] as const;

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

/** Image layers on top of the background, bottom first: patches, then seasonal overlays. */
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
  if (winter) for (const s of SEASONAL) files.push(`kit/seasonal/${theme}/${s}.png`);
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
