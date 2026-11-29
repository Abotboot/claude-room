/**
 * Cards for the clock, the window, the coffee machine and the door: time, weather and today
 * from the event history. Pure: everything comes in through the arguments.
 */
import { idleWander } from '../scene/wander';
import { autoTheme, type Season, type Theme } from '../scene/office-look';
import type { RoomState } from '../../../src/shared/state';
import type { DaySummary, Visit } from './day-summary';
import {
  cap,
  card,
  clockTime,
  duration,
  plural,
  present,
  type CardRow,
  type CardSection,
  type ItemCardModel,
} from './item-card';

/** Today's history, or why it is not there ("History is off", "Loading…"). */
export type Today = DaySummary | string;

function todayRows(today: Today): CardSection {
  if (typeof today === 'string') return { heading: 'Today', rows: [], empty: today };
  if (today.firstAt === null || today.lastAt === null)
    return { heading: 'Today', rows: [], empty: 'No agent has worked yet today.' };
  return {
    heading: 'Today',
    rows: [
      { text: 'Agents at work', note: `about ${duration(today.activeMs)}` },
      { text: 'First activity', note: clockTime(today.firstAt) },
      { text: 'Latest activity', note: clockTime(today.lastAt) },
    ],
  };
}

/** When each part of the day starts, from the same hours Auto lighting uses. */
export function themeStarts(now: number): { theme: Theme; hour: number }[] {
  const d = new Date(now);
  const out: { theme: Theme; hour: number }[] = [];
  let prev: Theme | null = null;
  for (let h = 0; h < 24; h++) {
    const theme = autoTheme(new Date(d.getFullYear(), d.getMonth(), d.getDate(), h));
    if (theme !== prev && h > 0) out.push({ theme, hour: h });
    prev = theme;
  }
  return out;
}

export interface ClockInput {
  readonly now: number;
  readonly today: Today;
  /** The lighting picked in the controls: 'auto' follows the clock. */
  readonly lighting: Theme | 'auto';
}

export function clockCard({ now, today, lighting }: ClockInput): ItemCardModel {
  const current = autoTheme(new Date(now));
  const light: CardRow[] = themeStarts(now).map(({ theme, hour }) => ({
    text: cap(theme),
    note: `from ${String(hour).padStart(2, '0')}:00${theme === current ? ' · now' : ''}`,
  }));
  const handPicked =
    lighting === 'auto'
      ? 'Auto lighting follows these hours (an empty office stays at night).'
      : `Lighting is set to ${cap(lighting)} by hand; Auto follows these hours.`;
  return card('Clock', {
    lead: `It is ${clockTime(now)}.`,
    sections: [
      todayRows(today),
      { heading: 'The light in the room', rows: [...light, { text: handPicked }] },
    ],
  });
}

export interface WindowInput {
  readonly theme: Theme;
  readonly raining: boolean;
  readonly season: Season | null;
  /** Focus mode turns the rain off. */
  readonly focus: boolean;
}

const SEASON_LOOK: Readonly<Record<Season, string>> = {
  spring: 'Spring: blossom and birds',
  summer: 'Summer: sunshade and ice cream',
  autumn: 'Autumn: falling leaves',
  winter: 'Winter: snow on the window',
};

export function windowCard({ theme, raining, season, focus }: WindowInput): ItemCardModel {
  const weather = raining
    ? 'Rain on the glass'
    : focus
      ? 'Dry (focus mode keeps the rain off)'
      : 'Dry';
  return card('Window', {
    picture: 'window',
    lead: 'The view outside right now.',
    sections: [
      {
        heading: 'Outside',
        rows: [
          { text: 'Time of day', note: cap(theme) },
          { text: 'Weather', note: weather },
          { text: 'Season', note: season ? SEASON_LOOK[season] : 'No season decorations' },
        ],
      },
    ],
  });
}

export interface CoffeeInput {
  readonly now: number;
  readonly state: RoomState | null;
  readonly today: Today;
  /** Today's estimated cost; null while unknown. */
  readonly costUsd: string | null;
  readonly privacy: boolean;
  /** Idle breaks are on (off in focus mode and replay). */
  readonly wander: boolean;
}

export function coffeeCard({
  now,
  state,
  today,
  costUsd,
  privacy,
  wander,
}: CoffeeInput): ItemCardModel {
  const here = present(state).filter(
    (a) => a.status === 'break' || idleWander(a, now, wander)?.place === 'coffee',
  );
  const cost = privacy ? 'Hidden in privacy mode' : (costUsd ?? 'Not known yet');
  const breaks = typeof today === 'string' ? today : plural(today.coffeeBreaks, 'break');
  return card('Coffee machine', {
    sections: [
      {
        heading: 'Today',
        rows: [
          { text: 'Estimated cost', note: cost },
          { text: 'Coffee breaks (memory tidy-ups)', note: breaks },
        ],
      },
      {
        heading: 'At the machine now',
        rows: here.map((a) => ({
          text: a.name,
          note:
            a.status === 'break' ? 'tidying its memory' : `idle for ${duration(now - a.updatedAt)}`,
        })),
        empty: 'Nobody is having a coffee.',
      },
    ],
  });
}

const visitRow = (v: Visit): CardRow => ({
  text: v.helper ? `${v.name} (helper)` : v.name,
  note: clockTime(v.at),
});

/** Newest first, at most this many per list. */
const DOOR_ROWS = 12;

const recent = (list: readonly Visit[]): CardRow[] =>
  [...list].reverse().slice(0, DOOR_ROWS).map(visitRow);

export function doorCard(today: Today): ItemCardModel {
  if (typeof today === 'string')
    return card('Door', { sections: [{ heading: 'Today', rows: [], empty: today }] });
  const more = (list: readonly Visit[]) =>
    list.length > DOOR_ROWS ? ` (latest ${DOOR_ROWS} of ${list.length})` : '';
  return card('Door', {
    lead: `${plural(today.arrivals.length, 'arrival')} and ${plural(today.departures.length, 'departure')} today.`,
    sections: [
      {
        heading: `Came in${more(today.arrivals)}`,
        rows: recent(today.arrivals),
        empty: 'Nobody yet.',
      },
      {
        heading: `Left${more(today.departures)}`,
        rows: recent(today.departures),
        empty: 'Nobody yet.',
      },
    ],
  });
}
