/**
 * Checks the people part of a recipe. Shirts are one colour per project; any other field means
 * the world draws its own people (see draw-people.ts), with the defaults filling the gaps. A
 * people part with only shirts (or none at all) keeps the painted Classic people. Pure.
 */
import { DEFAULT_FIGURES, DEFAULT_WORLD } from './defaults';
import { GEARS, HAIR_STYLES, TOP_PATTERNS, type Figures, type World } from './recipe';
import {
  choiceField,
  choicesField,
  colourField,
  coloursField,
  isObject,
  type Notes,
  type Palette,
} from './validate-fields';

const FIGURE_KEYS = [
  'skins',
  'hairColours',
  'hairStyles',
  'bottoms',
  'pattern',
  'gear',
  'accents',
  'helperTop',
] as const;
const KNOWN = new Set<string>(['shirts', ...FIGURE_KEYS]);

function figuresOf(raw: Record<string, unknown>, pal: Palette, n: Notes): Figures | null {
  if (!FIGURE_KEYS.some((k) => raw[k] !== undefined)) return null;
  const d = DEFAULT_FIGURES;
  const colours = (key: 'skins' | 'hairColours' | 'bottoms' | 'accents') =>
    raw[key] === undefined ? d[key] : coloursField(raw[key], `people.${key}`, d[key], pal, n);
  return {
    skins: colours('skins'),
    hairColours: colours('hairColours'),
    hairStyles:
      raw.hairStyles === undefined
        ? d.hairStyles
        : choicesField(raw.hairStyles, 'people.hairStyles', HAIR_STYLES, d.hairStyles, n),
    bottoms: colours('bottoms'),
    pattern:
      raw.pattern === undefined
        ? d.pattern
        : (choiceField(
            raw.pattern,
            'people.pattern',
            TOP_PATTERNS,
            d.pattern,
            n,
          ) as Figures['pattern']),
    gear:
      raw.gear === undefined
        ? d.gear
        : (choiceField(raw.gear, 'people.gear', GEARS, d.gear, n) as Figures['gear']),
    accents: colours('accents'),
    helperTop:
      raw.helperTop === undefined
        ? d.helperTop
        : colourField(raw.helperTop, 'people.helperTop', d.helperTop, pal, n),
  };
}

export function peoplePart(raw: unknown, pal: Palette, n: Notes): World['people'] {
  const def = DEFAULT_WORLD.people;
  if (raw === undefined) return def;
  if (!isObject(raw)) {
    n.add('people: should be a group of settings; using the default.');
    return def;
  }
  for (const key of Object.keys(raw))
    if (!KNOWN.has(key)) n.add(`people.${key}: not something people have; skipped.`);
  const shirts =
    raw.shirts === undefined
      ? def.shirts
      : coloursField(raw.shirts, 'people.shirts', def.shirts, pal, n);
  return { shirts, figures: figuresOf(raw, pal, n) };
}
