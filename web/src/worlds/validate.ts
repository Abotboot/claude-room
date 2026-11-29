/**
 * Checks a world recipe and fills in what is missing. Never throws: every problem becomes a
 * friendly note and the part falls back to its default, so a half-written world still draws.
 * Pure.
 */
import { THEMES, type Theme } from '../scene/office-look';
import { DEFAULT_WORLD } from './defaults';
import {
  DESK_PROPS,
  DESK_STYLES,
  EXTRAS,
  FLOOR_PATTERNS,
  OUTSIDES,
  PLANT_KINDS,
  RACK_STYLES,
  RUG_PATTERNS,
  WALL_PATTERNS,
  WINDOW_LIGHTS,
  type Extra,
  type Lighting,
  type Rgb,
  type World,
} from './recipe';
import { peoplePart } from './validate-people';
import {
  choiceField,
  choicesField,
  colourField,
  coloursField,
  HEX,
  isObject,
  Notes,
  parseColour,
  type Palette,
} from './validate-fields';

export { parseColour } from './validate-fields';

export interface Checked {
  readonly world: World;
  /** One plain sentence per problem; empty when the recipe is fine. */
  readonly problems: readonly string[];
}

/** A colour, a colour that may be left out (null), colours, one choice, or a list of choices. */
type Field =
  'colour' | 'colour?' | 'colours' | readonly string[] | { readonly many: readonly string[] };

/** Which fields each simple part has and what they hold. */
const PARTS: Readonly<Record<string, Readonly<Record<string, Field>>>> = {
  wall: { pattern: WALL_PATTERNS, base: 'colour', accent: 'colour', trim: 'colour' },
  floor: { pattern: FLOOR_PATTERNS, base: 'colour', accent: 'colour' },
  desks: {
    top: 'colour',
    front: 'colour',
    style: DESK_STYLES,
    glow: 'colour',
    rim: 'colour?',
    props: { many: DESK_PROPS },
  },
  chairs: { seat: 'colour', frame: 'colour', edge: 'colour?' },
  monitors: { frame: 'colour', edge: 'colour?', standby: 'colour?' },
  plants: { pot: 'colour', leaf: 'colour', kind: PLANT_KINDS, glow: 'colour' },
  signs: { main: 'colour', second: 'colour' },
  lamps: { pole: 'colour', shade: 'colour', glow: 'colour' },
  shelves: { wood: 'colour', books: 'colours' },
  board: { frame: 'colour', surface: 'colour', lines: 'colour', text: 'colour' },
  rug: { pattern: RUG_PATTERNS, base: 'colour', accent: 'colour' },
  door: { wood: 'colour', handle: 'colour' },
  clock: { face: 'colour', rim: 'colour' },
  machines: { body: 'colour', light: 'colour', rack: RACK_STYLES },
  sofa: { base: 'colour', cushion: 'colour' },
};
const OTHER_KEYS = new Set(['id', 'name', 'palette', 'window', 'extras', 'lighting', 'people']);
const ID = /^[a-z0-9][a-z0-9-]{0,31}$/;
function fieldValue(
  field: Field,
  v: unknown,
  at: string,
  def: unknown,
  pal: Palette,
  n: Notes,
): unknown {
  if (field === 'colour' || field === 'colour?') return colourField(v, at, def as Rgb, pal, n);
  if (field === 'colours') return coloursField(v, at, def as Rgb[], pal, n);
  if ('many' in field) return choicesField(v, at, field.many, def as readonly string[], n);
  return choiceField(v, at, field, def, n);
}

/** One simple part: every field checked, anything missing kept from the default. */
function part(name: string, raw: unknown, pal: Palette, n: Notes): Record<string, unknown> {
  const fallback = DEFAULT_WORLD[name as keyof World] as unknown as Record<string, unknown>;
  if (raw === undefined) return fallback;
  if (!isObject(raw)) {
    n.add(`${name}: should be a group of settings; using the default.`);
    return fallback;
  }
  const spec = PARTS[name] ?? {};
  for (const key of Object.keys(raw))
    if (!Object.hasOwn(spec, key)) n.add(`${name}.${key}: not something a ${name} has; skipped.`);
  return Object.fromEntries(
    Object.entries(spec).map(([key, field]) => {
      const v = raw[key];
      const at = `${name}.${key}`;
      const def = fallback[key];
      return [key, v === undefined ? def : fieldValue(field, v, at, def, pal, n)];
    }),
  );
}

function windowPart(raw: unknown, pal: Palette, n: Notes): World['window'] {
  const def = DEFAULT_WORLD.window;
  if (raw === undefined) return def;
  if (!isObject(raw)) {
    n.add('window: should be a group of settings; using the default.');
    return def;
  }
  const outside =
    raw.outside === undefined
      ? def.outside
      : (choiceField(
          raw.outside,
          'window.outside',
          OUTSIDES,
          def.outside,
          n,
        ) as World['window']['outside']);
  const frame =
    raw.frame === undefined ? def.frame : colourField(raw.frame, 'window.frame', def.frame, pal, n);
  const sky = isObject(raw.sky) ? raw.sky : {};
  const pick = (t: Theme): readonly [Rgb, Rgb] => {
    const v = sky[t];
    if (v === undefined) return def.sky[t];
    const pair = Array.isArray(v) ? v.map((c) => parseColour(c, pal)) : [];
    const [top, bottom] = pair;
    if (pair.length === 2 && top != null && bottom != null) return [top, bottom];
    n.add(`window.sky.${t}: needs two colours (top, bottom); using the default.`);
    return def.sky[t];
  };
  return {
    outside,
    frame,
    sky: Object.fromEntries(THEMES.map((t) => [t, pick(t)])) as World['window']['sky'],
    ...windowLight(raw, def, pal, n),
  };
}

/** What the window throws on the floor, and the sunbeam's colour. */
function windowLight(
  raw: Record<string, unknown>,
  def: World['window'],
  pal: Palette,
  n: Notes,
): Pick<World['window'], 'light' | 'beam'> {
  const light =
    raw.light === undefined
      ? def.light
      : (choiceField(
          raw.light,
          'window.light',
          WINDOW_LIGHTS,
          def.light,
          n,
        ) as World['window']['light']);
  const beam =
    raw.beam === undefined
      ? def.beam
      : colourField(raw.beam, 'window.beam', def.beam as Rgb, pal, n);
  return { light, beam };
}

function extrasPart(raw: unknown, n: Notes): readonly Extra[] {
  if (raw === undefined) return DEFAULT_WORLD.extras;
  const list = Array.isArray(raw) ? raw : [];
  if (!Array.isArray(raw)) n.add('extras: should be a list; none shown.');
  const good = list.filter((e): e is Extra => (EXTRAS as readonly unknown[]).includes(e));
  for (const e of list)
    if (!good.includes(e as Extra))
      n.add(`extras: ${JSON.stringify(e)} is not an extra this office can draw; skipped.`);
  return [...new Set(good)];
}

const strength = (v: unknown, at: string, fallback: number, n: Notes): number => {
  if (v === undefined) return fallback;
  if (typeof v === 'number' && v >= 0 && v <= 1) return v;
  n.add(`${at}: should be a number from 0 to 1; using ${fallback}.`);
  return fallback;
};

function lightingPart(raw: unknown, pal: Palette, n: Notes): World['lighting'] {
  const table = isObject(raw) ? raw : {};
  if (raw !== undefined && !isObject(raw))
    n.add('lighting: should be a table per time of day; using the default.');
  const one = (t: Theme): Lighting => {
    const def = DEFAULT_WORLD.lighting[t];
    const v = table[t];
    if (v === undefined) return def;
    const r = isObject(v) ? v : {};
    const at = `lighting.${t}`;
    return {
      ambient:
        r.ambient === undefined
          ? def.ambient
          : colourField(r.ambient, `${at}.ambient`, def.ambient, pal, n),
      ambientStrength: strength(r.ambientStrength, `${at}.ambientStrength`, def.ambientStrength, n),
      lampGlow: strength(r.lampGlow, `${at}.lampGlow`, def.lampGlow, n),
      windowLight: strength(r.windowLight, `${at}.windowLight`, def.windowLight, n),
      shadow: strength(r.shadow, `${at}.shadow`, def.shadow, n),
    };
  };
  return Object.fromEntries(THEMES.map((t) => [t, one(t)])) as World['lighting'];
}

function readPalette(raw: unknown, n: Notes): Palette {
  if (raw === undefined) return {};
  if (!isObject(raw)) {
    n.add('palette: should be named colours like { wood: "#8a5a36" }; ignored.');
    return {};
  }
  const good = Object.entries(raw).filter(([k, v]) => {
    const ok = typeof v === 'string' && HEX.test(v);
    if (!ok) n.add(`palette.${k}: ${JSON.stringify(v)} is not a "#rrggbb" colour; skipped.`);
    return ok;
  });
  return Object.fromEntries(good) as Palette;
}

function identity(raw: Record<string, unknown>, n: Notes): { id: string; name: string } {
  const id = typeof raw.id === 'string' && ID.test(raw.id) ? raw.id : DEFAULT_WORLD.id;
  if (id !== raw.id)
    n.add(
      `id: ${JSON.stringify(raw.id)} should be lowercase letters, digits and dashes; using "${id}".`,
    );
  const name =
    typeof raw.name === 'string' && raw.name.trim() !== '' ? raw.name.trim().slice(0, 40) : id;
  if (name !== raw.name) n.add(`name: should be a short bit of text; showing "${name}".`);
  return { id, name };
}

/** A recipe checked and completed: always a drawable world, plus what was wrong with it. */
export function checkRecipe(raw: unknown): Checked {
  const n = new Notes();
  if (!isObject(raw)) {
    n.add(
      'The recipe should be an object with an id, a name and parts; drawing the default world.',
    );
    return { world: DEFAULT_WORLD, problems: n.list };
  }
  const pal = readPalette(raw.palette, n);
  for (const key of Object.keys(raw))
    if (!Object.hasOwn(PARTS, key) && !OTHER_KEYS.has(key))
      n.add(`${key}: not a part this world knows; skipped.`);
  const parts = Object.fromEntries(Object.keys(PARTS).map((k) => [k, part(k, raw[k], pal, n)]));
  const world = {
    ...DEFAULT_WORLD,
    ...parts,
    ...identity(raw, n),
    window: windowPart(raw.window, pal, n),
    extras: extrasPart(raw.extras, n),
    lighting: lightingPart(raw.lighting, pal, n),
    people: peoplePart(raw.people, pal, n),
  } as World;
  return { world, problems: n.list };
}
