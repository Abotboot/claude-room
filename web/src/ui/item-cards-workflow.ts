/**
 * The workflow board's card: one section per helper run on show, with a progress bar, how long
 * it has run and the latest finished helpers. Pure. Results are agent text: hidden in privacy.
 */
import { codeName } from '../../../src/shared/anonymize';
import type { RoomState } from '../../../src/shared/state';
import {
  BOARD_LINGER_MS,
  FANOUT_MIN,
  type BoardHelper,
  type WorkflowBoard,
} from '../../../src/shared/workflows';
import {
  card,
  clockTime,
  duration,
  type CardRow,
  type CardSection,
  type ItemCardModel,
} from './item-card';

export interface WorkflowCardInput {
  readonly boards: readonly WorkflowBoard[];
  readonly now: number;
  /** The office on screen (privacy-filtered, names hidden when asked). */
  readonly state: RoomState | null;
  readonly privacy: boolean;
  readonly hideNames: boolean;
  readonly readOnly: boolean;
}

export const TITLE = 'Workflow board';
export const NO_RUNS = `No helper runs right now. A board goes up when one session runs ${FANOUT_MIN} or more helpers at once.`;
const LEAD = `Helpers working side by side for one session. A board comes down ${BOARD_LINGER_MS / 60_000} minutes after its run ends.`;

/** The main session's name as the rest of the page shows it. */
export function runName(b: WorkflowBoard, state: RoomState | null, hideNames: boolean): string {
  const live = state?.agents[b.sessionId]?.name;
  if (live) return live;
  return hideNames ? codeName(b.project) : b.project || 'A session';
}

const counts = (b: WorkflowBoard): string =>
  `${b.done} done · ${b.running} running · ${b.failed} failed`;

const timing = (b: WorkflowBoard, now: number): string =>
  b.endedAt === null
    ? `running ${duration(now - b.startedAt)}`
    : `took ${duration(b.endedAt - b.startedAt)} · ended ${clockTime(b.endedAt)}`;

function helperRow(h: BoardHelper, privacy: boolean): CardRow {
  const plain = h.status === 'done' ? 'Finished' : 'Did not finish';
  return {
    text: privacy || !h.result ? plain : h.result,
    note: `${h.type} · ${h.status === 'done' ? 'done' : 'failed'} ${clockTime(h.at)}`,
  };
}

function boardSection(b: WorkflowBoard, input: WorkflowCardInput): CardSection {
  const name = runName(b, input.state, input.hideNames);
  const here = !input.readOnly && input.state?.agents[b.sessionId] !== undefined;
  const head: CardRow = { text: counts(b), note: timing(b, input.now) };
  const show: CardRow[] = here ? [{ text: `Show ${name}`, action: `select:${b.sessionId}` }] : [];
  return {
    heading: `${name} · ${b.total} helpers`,
    progress: { done: b.done, failed: b.failed, running: b.running, total: b.total },
    rows: [head, ...b.recent.map((h) => helperRow(h, input.privacy)), ...show],
  };
}

export function workflowCard(input: WorkflowCardInput): ItemCardModel {
  if (input.boards.length === 0) return card(TITLE, { lead: NO_RUNS, look: 'board' });
  return card(TITLE, {
    lead: LEAD,
    look: 'board',
    sections: input.boards.map((b) => boardSection(b, input)),
  });
}
