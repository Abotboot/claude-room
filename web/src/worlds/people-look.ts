/**
 * How one person of a drawn world looks, picked from the world's people lists by a stable hash
 * of the agent id: the same agent always gets the same skin, hair, trousers and accent. Pure.
 */
import { pickBy } from '../scene/palette';
import type { Figures, Gear, HairStyle, Rgb, TopPattern } from './recipe';

export type FigureKind = 'agent' | 'helper';

export interface PersonLook {
  readonly kind: FigureKind;
  readonly skin: Rgb;
  readonly hair: Rgb;
  readonly hairStyle: HairStyle;
  readonly bottom: Rgb;
  readonly pattern: TopPattern;
  readonly gear: Gear;
  readonly accent: Rgb;
  /** The painted helper shirt is re-coloured to this (grown-ups' shirts are tinted live). */
  readonly helperTop: Rgb;
}

/** Each trait has its own salt so they vary independently of one another. */
export function personLook(agentId: string, figures: Figures, kind: FigureKind): PersonLook {
  const pick = <T>(list: readonly T[], trait: string): T => pickBy(list, `${trait}|${agentId}`);
  return {
    kind,
    skin: pick(figures.skins, 'skin'),
    hair: pick(figures.hairColours, 'hair'),
    hairStyle: pick(figures.hairStyles, 'cut'),
    bottom: pick(figures.bottoms, 'bottom'),
    pattern: figures.pattern,
    gear: figures.gear,
    accent: pick(figures.accents, 'accent'),
    helperTop: figures.helperTop,
  };
}

/** Same key, same pixels: people who happen to look alike share one drawn sheet. */
export const lookKey = (l: PersonLook): string =>
  [l.kind, l.skin, l.hair, l.hairStyle, l.bottom, l.pattern, l.gear, l.accent, l.helperTop]
    .map(String)
    .join('|');
