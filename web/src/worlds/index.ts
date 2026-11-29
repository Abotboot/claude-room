/**
 * Every office world. 'classic' is the painted office (its own pictures and kit layers) and
 * stays the default; the others are recipes drawn by code. A new world is one new file in
 * recipes/ plus one line here. Pure.
 */
import { cozyCabin } from './recipes/cozy-cabin';
import { cyberpunkLoft } from './recipes/cyberpunk-loft';
import { spaceStation } from './recipes/space-station';
import type { World, WorldRecipe } from './recipe';
import { checkRecipe } from './validate';

export const CLASSIC = 'classic';

export interface WorldEntry {
  readonly id: string;
  readonly name: string;
  /** null for Classic (the painted office); otherwise the checked, drawable world. */
  readonly world: World | null;
}

const RECIPES: readonly WorldRecipe[] = [spaceStation, cozyCabin, cyberpunkLoft];

/** Recipes checked once; a recipe whose id clashes with an earlier one is left out. */
export function buildRegistry(recipes: readonly WorldRecipe[]): readonly WorldEntry[] {
  const out: WorldEntry[] = [{ id: CLASSIC, name: 'Classic', world: null }];
  for (const r of recipes) {
    const { world } = checkRecipe(r);
    if (out.some((e) => e.id === world.id)) continue;
    out.push({ id: world.id, name: world.name, world });
  }
  return out;
}

export const WORLDS: readonly WorldEntry[] = buildRegistry(RECIPES);

/** The world with this id, or Classic. */
export const worldById = (id: string | null | undefined): WorldEntry =>
  WORLDS.find((w) => w.id === id) ?? (WORLDS[0] as WorldEntry);

/**
 * Which world to show: ?world=<id> (for this page only, not saved) wins over the one saved in
 * this browser; anything unknown means Classic.
 */
export function pickWorld(search: string, saved: string | null): WorldEntry {
  const param = new URLSearchParams(search).get('world');
  if (param !== null && WORLDS.some((w) => w.id === param)) return worldById(param);
  return worldById(saved);
}

/**
 * Whether the Classic window effects (rain on the glass, the pigeon on the sill, the window
 * cleaner) belong in this world's window: in Classic and in a world looking out on the city.
 * A world with its own view (stars, snowy forest, neon rain) draws its own weather.
 */
export const classicWindow = (world: World | null): boolean =>
  world === null || world.window.outside === 'city';
