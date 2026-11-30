/**
 * What an office item's card shows: plain data, built by the pure card builders and drawn
 * by ItemCard (text only). Also the small shared helpers the builders use. Pure.
 */
import type { Agent, RoomState } from '../../../src/shared/state';

export interface CardRow {
  readonly text: string;
  /** Smaller text after the row: a time, a name, a count. */
  readonly note?: string;
  /** Makes the row a button that runs this action (e.g. "select:<agent id>"). */
  readonly action?: string;
  /** Makes the row a link that opens in a new tab: https://github.com/ only. */
  readonly href?: string;
}

export interface CardSection {
  readonly heading: string;
  readonly rows: readonly CardRow[];
  /** Shown when there are no rows. */
  readonly empty?: string;
  /** A progress bar under the heading (the workflow board). */
  readonly progress?: CardProgress;
  /** Rows are lines of code: fixed width, spaces kept (the daily puzzle). */
  readonly code?: boolean;
}

export interface CardProgress {
  readonly done: number;
  readonly failed: number;
  readonly running: number;
  readonly total: number;
}

export interface CardOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

/** A small picker on the card (posters, plants): changes the office look. */
export interface CardChoice {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly CardOption[];
}

export interface CardButton {
  readonly action: string;
  readonly label: string;
}

export interface ItemCardModel {
  readonly title: string;
  readonly lead?: string;
  /** A picture to draw above the text: 'window' is a zoomed view out of the window. */
  readonly picture?: 'window';
  /** 'board': drawn like a whiteboard (the workflow board). */
  readonly look?: 'board';
  readonly sections: readonly CardSection[];
  readonly choices: readonly CardChoice[];
  readonly buttons: readonly CardButton[];
}

export const card = (
  title: string,
  parts: Partial<Omit<ItemCardModel, 'title'>> = {},
): ItemCardModel => ({ title, sections: [], choices: [], buttons: [], ...parts });

const pad = (n: number) => String(n).padStart(2, '0');

/** 24-hour local time, HH:MM. */
export const clockTime = (ms: number): string => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Rounded duration: "45s", "12m", "2h 05m". */
export function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${pad(m % 60)}m`;
}

export const plural = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;

/** Agents still in the room (not walking out), oldest first. */
export const present = (state: RoomState | null): Agent[] =>
  Object.values(state?.agents ?? {})
    .filter((a) => a.status !== 'leaving')
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

/** First letter up: "evening" → "Evening". */
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
