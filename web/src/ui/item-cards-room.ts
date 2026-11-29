/**
 * Cards for the whiteboard, boss desk, couch, wall frame, bookshelf, trophy shelf, posters and
 * plants. Pure: the room state comes in already privacy-filtered (and with names hidden when
 * asked), so nothing here can show more than the rest of the page.
 */
import { codeName } from '../../../src/shared/anonymize';
import {
  ACHIEVEMENTS,
  isUnlocked,
  unlockFor,
  type Progress,
} from '../../../src/shared/achievements';
import type { PendingApproval } from '../../../src/shared/approvals';
import { lastWeek, WEEK_MS } from '../../../src/shared/newspaper';
import type { RoomState } from '../../../src/shared/state';
import type { Todo } from '../../../src/shared/todos';
import { idleWander } from '../scene/wander';
import { PLANTS, type Plant, type PlantSpot } from '../scene/office-look';
import { SPOT_PLACE } from '../scene/hotspots';
import {
  cap,
  card,
  duration,
  plural,
  present,
  type CardRow,
  type CardSection,
  type ItemCardModel,
} from './item-card';

const COLUMNS: readonly { status: Todo['status']; heading: string }[] = [
  { status: 'pending', heading: 'To do' },
  { status: 'in_progress', heading: 'Doing' },
  { status: 'completed', heading: 'Done' },
];
const PER_COLUMN = 12;

/** Every agent's tasks in one card; each list's owner can be put up on the wall. */
export function whiteboardCard(state: RoomState | null, readOnly: boolean): ItemCardModel {
  const owners = present(state).filter((a) => a.todos.length > 0);
  const columns: CardSection[] = COLUMNS.map(({ status, heading }) => {
    const rows = owners.flatMap((a) =>
      a.todos.filter((t) => t.status === status).map((t) => ({ text: t.text, note: a.name })),
    );
    const extra = rows.length > PER_COLUMN ? ` (${PER_COLUMN} of ${rows.length})` : '';
    return {
      heading: `${heading}${extra}`,
      rows: rows.slice(0, PER_COLUMN),
      empty: 'Nothing here.',
    };
  });
  if (owners.length === 0)
    return card('Whiteboard', { lead: 'No agent has a task list right now.' });
  const wall: CardSection = {
    heading: readOnly ? 'Lists' : 'Put a list on the wall',
    rows: owners.map((a) => ({
      text: a.name,
      note: plural(a.todos.length, 'task'),
      ...(readOnly ? {} : { action: `select:${a.id}` }),
    })),
  };
  return card('Whiteboard', { sections: [...columns, wall] });
}

export interface BossInput {
  readonly now: number;
  readonly state: RoomState | null;
  /** Approvals this page may answer (empty in privacy mode, replay and on phones). */
  readonly approvals: readonly PendingApproval[];
  readonly readOnly: boolean;
}

export function bossCard({ now, state, approvals, readOnly }: BossInput): ItemCardModel {
  const agents = state?.agents ?? {};
  const asks: CardRow[] = approvals.map((a) => ({
    text: `${agents[a.agentId]?.name ?? 'An agent'} wants to use ${a.tool}`,
    note: `waiting ${duration(now - a.createdAt)}`,
    ...(readOnly ? {} : { action: 'review' }),
  }));
  const asked = new Set(approvals.map((a) => a.agentId));
  const queue: CardRow[] = (state?.bossQueue ?? []).flatMap((id) => {
    const a = agents[id];
    if (!a || asked.has(id)) return [];
    const since = a.waitingSince === null ? '' : ` · ${duration(now - a.waitingSince)}`;
    return [
      {
        text: `${a.name}: ${a.question ?? 'has a question'}`,
        note: `waiting${since}`,
        ...(readOnly ? {} : { action: `select:${id}` }),
      },
    ];
  });
  return card('Boss desk', {
    lead: 'Everything waiting for you.',
    sections: [
      { heading: 'Waiting for your OK', rows: asks, empty: 'No approvals waiting here.' },
      { heading: 'Waiting at the desk', rows: queue, empty: 'Nobody else is waiting.' },
    ],
    buttons: readOnly ? [] : [{ action: 'paper', label: 'Read the newspaper' }],
  });
}

export function couchCard(state: RoomState | null, now: number, wander: boolean): ItemCardModel {
  const resting = present(state).flatMap((a): CardRow[] => {
    const since = duration(now - a.updatedAt);
    if (a.status === 'done') return [{ text: a.name, note: `finished, resting ${since}` }];
    if (a.status === 'lounging') return [{ text: a.name, note: `napping ${since}` }];
    if (idleWander(a, now, wander)?.place === 'sofa')
      return [{ text: a.name, note: `on a break, idle ${since}` }];
    return [];
  });
  return card('Couch', {
    sections: [{ heading: 'On a break', rows: resting, empty: 'Everyone is at work.' }],
  });
}

/** What /api/employee says, or why there is no answer. */
export type EmployeeInfo = { readonly project: string | null; readonly tools: number } | string;

export function employeeCard(info: EmployeeInfo, hideNames: boolean): ItemCardModel {
  if (typeof info === 'string') return card('Employee of the month', { lead: info });
  if (info.project === null)
    return card('Employee of the month', { lead: 'Nobody has worked in the last 30 days yet.' });
  const project = hideNames ? codeName(info.project) : info.project;
  return card('Employee of the month', {
    lead: project,
    sections: [
      {
        heading: 'Why',
        rows: [
          { text: 'The busiest project of the last 30 days' },
          { text: 'Tool calls', note: info.tools.toLocaleString('en-US') },
        ],
      },
    ],
  });
}

const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
/** The event store keeps 30 days (RETENTION_MS on the server). */
export const HISTORY_MS = 30 * 24 * 60 * 60_000;
/** At most this many past editions; fewer when the oldest week starts before the history. */
const EDITIONS = 4;

/** How many past weeks still have every day in the event store, newest first. */
export function editionsKept(now: number): number {
  const kept = Array.from({ length: EDITIONS }, (_, i) => lastWeek(now - i * WEEK_MS)).filter(
    (week) => week.from >= now - HISTORY_MS,
  );
  return kept.length;
}

export interface ShelfInput {
  readonly now: number;
  /** Why there are no past days here (phones, the demo), or null when there are. */
  readonly history: string | null;
  readonly readOnly: boolean;
}

export function bookshelfCard({ now, history, readOnly }: ShelfInput): ItemCardModel {
  if (history !== null) return card('Bookshelf', { lead: history });
  const papers: CardRow[] = Array.from({ length: editionsKept(now) }, (_, i) => {
    const week = lastWeek(now - i * WEEK_MS);
    return {
      text: `Week of ${DATE.format(week.from)}`,
      note: i === 0 ? 'latest' : '',
      ...(readOnly ? {} : { action: `paper:${i}` }),
    };
  });
  return card('Bookshelf', {
    lead: 'Past days: the replay and the weekly newspapers.',
    sections: [{ heading: 'The Claude Room Times', rows: papers }],
    buttons: readOnly ? [] : [{ action: 'replay', label: 'Replay the last 24 hours' }],
  });
}

export function trophyCard(p: Progress, readOnly: boolean): ItemCardModel {
  const earned = ACHIEVEMENTS.filter((a) => p.earned.includes(a.id));
  return card('Trophy shelf', {
    lead: `${earned.length} of ${ACHIEVEMENTS.length} achievements earned.`,
    sections: [
      {
        heading: 'Earned',
        rows: earned.map((a) => ({ text: a.title, note: a.hint })),
        empty: 'None yet.',
      },
    ],
    buttons: readOnly ? [] : [{ action: 'stats', label: 'All achievements' }],
  });
}

export function posterCard(on: boolean, readOnly: boolean): ItemCardModel {
  if (readOnly)
    return card('Posters', { lead: on ? 'Posters are up on the wall.' : 'The wall is bare.' });
  return card('Posters', {
    lead: 'Put the posters up or take them down. Saved in this browser.',
    choices: [
      {
        id: 'posters',
        label: 'Posters',
        value: on ? 'on' : 'off',
        options: [
          { value: 'on', label: 'On the wall' },
          { value: 'off', label: 'Taken down' },
        ],
      },
    ],
  });
}

export interface PlantInput {
  readonly spot: PlantSpot;
  readonly plant: Plant;
  /** Earned achievement ids: some plants unlock with work. */
  readonly earned: readonly string[];
  readonly readOnly: boolean;
}

const plantLabel = (p: Plant) => (p === 'default' ? 'The usual plant' : cap(p));

export function plantCard({ spot, plant, earned, readOnly }: PlantInput): ItemCardModel {
  const title = `Plant (${SPOT_PLACE[spot]})`;
  if (readOnly) return card(title, { lead: plantLabel(plant) });
  const options = PLANTS.map((p) => {
    const locked = p !== plant && !isUnlocked('plant', p, earned);
    const lock = locked ? ` (unlock: ${unlockFor('plant', p)?.title ?? 'later'})` : '';
    return { value: p, label: `${plantLabel(p)}${lock}`, disabled: locked };
  });
  return card(title, {
    lead: 'Pick a plant for this spot. Saved in this browser.',
    choices: [{ id: `plant:${spot}`, label: 'Plant', value: plant, options }],
  });
}
