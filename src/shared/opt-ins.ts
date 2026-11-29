/**
 * Which opt-in features this office has on: approve from the screen, messages from the screen,
 * GitHub in the office and the office starting by itself. It also says whether this office was
 * started in the background (by the hook or at login). The server answers GET /api/opt-ins (this computer only); the
 * settings panel shows each one with the command that turns it on or off. Status only: the
 * page can never change an opt-in, only the CLI can (it asks first and makes a backup).
 */
import { z } from 'zod';

export const OptInsSchema = z.object({
  approve: z.boolean(),
  messages: z.boolean(),
  github: z.boolean(),
  autostart: z.boolean(),
  /** Not an opt-in: this office was started by the hook or a login item. */
  background: z.boolean(),
});
export type OptIns = z.infer<typeof OptInsSchema>;
export type OptInKey = Exclude<keyof OptIns, 'background'>;

export const OPT_IN_KEYS: readonly OptInKey[] = ['approve', 'messages', 'github', 'autostart'];

const NAME: Record<OptInKey, string> = {
  approve: 'Approve from the screen',
  messages: 'Messages from the screen',
  github: 'GitHub in the office',
  autostart: 'Office starts by itself',
};
const FLAG: Record<OptInKey, string> = {
  approve: 'approve-from-screen',
  messages: 'messages-from-screen',
  github: 'github',
  autostart: 'autostart',
};
/** What turning it on or off needs besides the command. */
const AFTER: Record<OptInKey, string> = {
  approve:
    'New Claude Code sessions pick it up. This checks your global settings and the folder ' +
    'Claude Room started in. Turned on with --project in another folder? Run ' +
    'npx claude-room doctor there.',
  messages: 'Then restart Claude Room and your Claude Code sessions.',
  github: 'Then restart Claude Room.',
  autostart: 'Takes effect with your next Claude Code session.',
};

export interface OptInRow {
  readonly key: OptInKey;
  readonly name: string;
  /** null while the status is unknown (the demo, or the office did not answer). */
  readonly on: boolean | null;
  /** The command that flips it: turns it on when off, off when on (both when unknown). */
  readonly command: string;
  readonly after: string;
}

const command = (key: OptInKey, on: boolean | null): string => {
  const turnOn = `npx claude-room install --${FLAG[key]}`;
  const turnOff = `npx claude-room install --no-${FLAG[key]}`;
  if (on === null) return `${turnOn} (or --no-${FLAG[key]})`;
  return on ? turnOff : turnOn;
};

/** One row per opt-in, in a fixed order, for the settings panel. */
export function optInRows(status: OptIns | null): OptInRow[] {
  return OPT_IN_KEYS.map((key) => {
    const on = status ? status[key] : null;
    return { key, name: NAME[key], on, command: command(key, on), after: AFTER[key] };
  });
}

/** Parses the server's answer; anything else counts as unknown. */
export function parseOptIns(raw: unknown): OptIns | null {
  const parsed = OptInsSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Shown at the top of the Opt-ins section for an office started by the hook or at login. */
export const BACKGROUND_NOTE = 'Running in the background.';

/**
 * The line saying this office runs in the background, or null. It lives in the settings panel,
 * not on the main view: the office page has no footer, and kiosk and stream views stay clean.
 * The phone never gets it, since /api/opt-ins answers this computer only.
 */
export const backgroundNote = (status: OptIns | null): string | null =>
  status?.background === true ? BACKGROUND_NOTE : null;
