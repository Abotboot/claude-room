/**
 * Pure helpers about Claude models: family, short display name, context window,
 * how much of it is left (the "energy bar") and which hat the character wears.
 */
import { truncate } from './labels';
import type { AgentUsage } from './transcript-meta';

/** Context window sizes in tokens. All window assumptions live here. */
export const CONTEXT_WINDOWS = {
  /** Assumed unless the model id says otherwise. */
  standard: 200_000,
  /** Ids carrying a "[1m]" suffix (Claude Code's 1M-context variants). */
  long: 1_000_000,
} as const;

export type ModelFamily = 'opus' | 'sonnet' | 'haiku';
export type HatName = 'crown' | 'cap' | 'headband';
export type EnergyLevel = 'ok' | 'warn' | 'low';

export const HAT_BY_FAMILY: Readonly<Record<ModelFamily, HatName>> = {
  opus: 'crown',
  sonnet: 'cap',
  haiku: 'headband',
};

/** Energy thresholds as a share of the context window left. */
export const ENERGY_OK_ABOVE = 0.5;
export const ENERGY_LOW_BELOW = 0.2;

const MAX_MODEL_ID = 100;
const MODEL_ID_RE = /^[A-Za-z0-9][\w.:@/-]*(\[\w{1,8}\])?$/;

/** A model id safe to show and store, or null. Model ids come from untrusted input. */
export function safeModelId(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 && v.length <= MAX_MODEL_ID && MODEL_ID_RE.test(v)
    ? v
    : null;
}

const FAMILIES: readonly ModelFamily[] = ['opus', 'sonnet', 'haiku'];
const LONG_RE = /\[1m\]/i;
const NAME_MAX = 24;

export function modelFamily(model: string | null): ModelFamily | null {
  if (!model) return null;
  const id = model.toLowerCase();
  return FAMILIES.find((f) => id.includes(f)) ?? null;
}

export const hatFor = (model: string | null): HatName | null => {
  const family = modelFamily(model);
  return family ? HAT_BY_FAMILY[family] : null;
};

const NEW_STYLE = /(opus|sonnet|haiku|fable|mythos)-(\d{1,2})(?:-(\d{1,2}))?(?!\d)/;
const OLD_STYLE = /(\d)(?:-(\d))?-(opus|sonnet|haiku)/;

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const version = (major: string, minor: string | undefined): string =>
  minor ? `${major}.${minor}` : major;

/** "claude-opus-4-6[1m]" -> "Opus 4.6 1M"; unknown ids are shortened as they are. */
export function modelShortName(model: string | null): string | null {
  if (!model) return null;
  const id = model.toLowerCase();
  const long = LONG_RE.test(id) ? ' 1M' : '';
  const n = NEW_STYLE.exec(id);
  if (n?.[1] && n[2]) return `${cap(n[1])} ${version(n[2], n[3])}${long}`;
  const o = OLD_STYLE.exec(id);
  if (o?.[1] && o[3]) return `${cap(o[3])} ${version(o[1], o[2])}${long}`;
  return truncate(model, NAME_MAX);
}

/** Window size for a model; a context already larger than the standard window must be long. */
export function contextWindowFor(model: string | null, contextTokens = 0): number {
  if (model && LONG_RE.test(model)) return CONTEXT_WINDOWS.long;
  return contextTokens > CONTEXT_WINDOWS.standard ? CONTEXT_WINDOWS.long : CONTEXT_WINDOWS.standard;
}

/** Share of the context window still free (0..1), or null when usage is unknown. */
export function contextLeft(model: string | null, usage: AgentUsage | null): number | null {
  if (!usage) return null;
  const window = contextWindowFor(model, usage.contextTokens);
  return Math.min(1, Math.max(0, 1 - usage.contextTokens / window));
}

export function energyLevel(left: number): EnergyLevel {
  if (left > ENERGY_OK_ABOVE) return 'ok';
  return left >= ENERGY_LOW_BELOW ? 'warn' : 'low';
}

/** "62% context left" for the sidebar and the hover label; null when usage is unknown. */
export function contextLabel(left: number | null): string | null {
  if (left === null) return null;
  const pct = Math.round(Math.min(1, Math.max(0, left)) * 100);
  const soon = left < ENERGY_LOW_BELOW && left > 0 ? ', compacting soon' : '';
  return `${pct}% context left${soon}`;
}
