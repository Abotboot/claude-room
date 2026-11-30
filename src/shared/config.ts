import { z } from 'zod';
import { DailyBudgetSchema } from './budget';

/** Per-project character settings, saved by the server in CLAUDE_ROOM_HOME/config.json. */

export const HATS = ['crown', 'cap', 'headband'] as const;
export type Hat = (typeof HATS)[number];
/** 'none' is an explicit "no hat" that also hides the model hat. */
export const HAT_OVERRIDES = ['none', ...HATS] as const;
export type HatOverride = (typeof HAT_OVERRIDES)[number];

export const MAX_NAME_LENGTH = 24;
export const MAX_PROJECT_KEY = 200;
export const MAX_PROJECTS = 200;
/** Upper bound for a config body; a full config is far smaller. */
export const MAX_CONFIG_BYTES = 64_000;

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

const NameSchema = z
  .string()
  .max(MAX_NAME_LENGTH * 4)
  .transform((s) => s.trim())
  .refine((s) => s.length <= MAX_NAME_LENGTH && !CONTROL.test(s), 'invalid name');

export const ProjectLookSchema = z.object({
  name: NameSchema.optional(),
  shirt: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .transform((s) => s.toLowerCase())
    .optional(),
  hat: z.enum(HAT_OVERRIDES).optional(),
});

export type ProjectLook = {
  readonly name?: string;
  readonly shirt?: string;
  readonly hat?: HatOverride;
};

export const RoomConfigSchema = z.object({
  version: z.literal(1),
  projects: z
    .record(
      z
        .string()
        .min(1)
        .max(MAX_PROJECT_KEY)
        .refine((s) => !CONTROL.test(s)),
      ProjectLookSchema,
    )
    .refine((p) => Object.keys(p).length <= MAX_PROJECTS, 'too many projects'),
  /** Cost guard: today's budget in USD. Missing means off. */
  dailyBudgetUsd: DailyBudgetSchema.optional(),
  /** Games add-on: off unless this is true. */
  games: z.boolean().optional(),
  /** Games add-on: Bug Hunt is on with the games unless this is false. */
  bugHunt: z.boolean().optional(),
});

export interface RoomConfig {
  readonly version: 1;
  readonly projects: Readonly<Record<string, ProjectLook>>;
  readonly dailyBudgetUsd?: number;
  readonly games?: true;
  readonly bugHunt?: false;
}

export const emptyConfig = (): RoomConfig => ({ version: 1, projects: {} });

/** Drops blank names and undefined fields so only real overrides are kept. */
function cleanLook(look: ProjectLook): ProjectLook {
  const name = look.name?.trim();
  return {
    ...(name ? { name } : {}),
    ...(look.shirt ? { shirt: look.shirt } : {}),
    ...(look.hat ? { hat: look.hat } : {}),
  };
}

/** Validates untrusted input. Returns null for anything that is not a valid config. */
export function parseConfig(raw: unknown): RoomConfig | null {
  const r = RoomConfigSchema.safeParse(raw);
  if (!r.success) return null;
  const projects = Object.fromEntries(
    Object.entries(r.data.projects).map(([k, v]) => [k, cleanLook(v)]),
  );
  const budget = r.data.dailyBudgetUsd;
  return {
    version: 1,
    projects,
    ...(budget === undefined ? {} : { dailyBudgetUsd: budget }),
    ...(r.data.games === true ? { games: true } : {}),
    ...(r.data.bugHunt === false ? { bugHunt: false } : {}),
  };
}

/** Immutable update of the games add-on switch (off drops the field). */
export function withGames(config: RoomConfig, on: boolean): RoomConfig {
  const { games: _old, ...rest } = config;
  return on ? { ...rest, games: true } : rest;
}

/** Immutable update of the Bug Hunt switch (on, the default, drops the field). */
export function withBugHunt(config: RoomConfig, on: boolean): RoomConfig {
  const { bugHunt: _old, ...rest } = config;
  return on ? rest : { ...rest, bugHunt: false };
}

/** Immutable update of the daily budget; null turns the cost guard off. */
export function withDailyBudget(config: RoomConfig, usd: number | null): RoomConfig {
  const { dailyBudgetUsd: _old, ...rest } = config;
  return usd === null ? rest : { ...rest, dailyBudgetUsd: usd };
}

/** Immutable update of one project's look; an empty look removes the project. */
export function withProjectLook(
  config: RoomConfig,
  project: string,
  look: ProjectLook,
): RoomConfig {
  const cleaned = cleanLook(look);
  const rest = Object.fromEntries(Object.entries(config.projects).filter(([k]) => k !== project));
  const projects = Object.keys(cleaned).length > 0 ? { ...rest, [project]: cleaned } : rest;
  return { ...config, projects };
}

export interface Look {
  readonly name: string | null;
  readonly shirt: number;
  readonly hat: Hat | null;
}

/** What a project's characters look like: overrides win over the defaults (incl. the model hat). */
export function resolveLook(
  config: RoomConfig,
  project: string,
  defaults: { readonly shirt: number; readonly hat: Hat | null },
): Look {
  const look = config.projects[project] ?? {};
  const hat = look.hat === undefined ? defaults.hat : look.hat === 'none' ? null : look.hat;
  return {
    name: look.name ?? null,
    shirt: look.shirt ? parseInt(look.shirt.slice(1), 16) : defaults.shirt,
    hat,
  };
}

/** Main agents are named "project" or "project #2"; the override replaces the project part. */
export function displayName(config: RoomConfig, project: string, name: string): string {
  return renameAgent(name, project, config.projects[project]?.name ?? null);
}

/** Same as displayName, for callers that already resolved the project's name override. */
export function renameAgent(name: string, project: string, override: string | null): string {
  if (!override) return name;
  if (name === project) return override;
  return name.startsWith(`${project} #`) ? `${override}${name.slice(project.length)}` : name;
}

/** Projects the editor can pick: everyone in the room plus anything already configured. */
export function knownProjects(
  agents: ReadonlyArray<{ readonly project: string }>,
  config: RoomConfig,
): string[] {
  return [...new Set([...agents.map((a) => a.project), ...Object.keys(config.projects)])].sort();
}

export const shirtHex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
