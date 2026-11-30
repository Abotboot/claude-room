/**
 * GitHub while you were away: the pull requests seen last time, compared with now. GitHub
 * state is not in the event history, so the page keeps a small snapshot when you leave. Pure.
 */
import { z } from 'zod';
import {
  BRANCH,
  CHECK_STATES,
  cleanText,
  MAX_PRS,
  prKey,
  type CheckState,
  type GithubView,
} from './github';

const MAX_SNAPSHOT = 40;
const MAX_SNAPSHOT_TITLE = 120;

export interface PrSeen {
  readonly title: string;
  readonly checks: CheckState;
  /** Its branch and whether it is yours: whether it would still be listed if open. */
  readonly branch?: string;
  readonly mine?: boolean;
}

/** Pull requests by repo#number, as they were when you last looked. */
export type PrSnapshot = Readonly<Record<string, PrSeen>>;

const SnapshotSchema = z
  .record(
    z.string().max(200),
    z.object({
      title: z.string().max(MAX_SNAPSHOT_TITLE * 2),
      checks: z.enum(CHECK_STATES),
      branch: z.string().regex(BRANCH).optional(),
      mine: z.boolean().optional(),
    }),
  )
  .refine((r) => Object.keys(r).length <= MAX_SNAPSHOT);

/** Validates a snapshot read back from the browser; anything odd becomes null. */
export function parsePrSnapshot(raw: unknown): PrSnapshot | null {
  const r = SnapshotSchema.safeParse(raw);
  return r.success ? r.data : null;
}

/** The pull requests on the card now, or null while GitHub is off or not ready. */
export function prSnapshot(view: GithubView | null): PrSnapshot | null {
  if (!view || view.state !== 'ready') return null;
  return Object.fromEntries(
    view.prs
      .slice(0, MAX_SNAPSHOT)
      .map((p) => [
        prKey(p.repo, p.number),
        {
          title: cleanText(p.title, MAX_SNAPSHOT_TITLE),
          checks: p.checks,
          branch: p.branch,
          mine: p.mine,
        },
      ]),
  );
}

export type GithubChangeKind = 'opened' | 'closed' | 'checks';

export interface GithubChange {
  readonly kind: GithubChangeKind;
  /** repo#number */
  readonly key: string;
  readonly title: string;
  /** The checks now ('opened' and 'checks'); the last known ones for 'closed'. */
  readonly checks: CheckState;
}

const SETTLED: ReadonlySet<CheckState> = new Set(['success', 'failure']);

const repoOf = (key: string): string => key.slice(0, key.lastIndexOf('#'));

/**
 * Whether the card would still list this pull request if it were open. The card only lists
 * pull requests for repos (and branches) agents in the office work in now, and only so many:
 * one that dropped off for any of those reasons may well be open still.
 */
function stillWatched(
  key: string,
  seen: PrSeen,
  view: GithubView,
  beforeCapped: boolean,
): boolean {
  if (beforeCapped || view.prs.length >= MAX_PRS) return false;
  const repo = repoOf(key);
  const desks = view.desks.filter((d) => d.repo === repo);
  if (desks.length === 0) return false;
  return seen.mine === true || desks.some((d) => d.branch === seen.branch);
}

/**
 * New pull requests, ones gone from the list (merged or closed) and checks that finished
 * with a new result. Nothing when either side is unknown. "Closed" only for pull requests
 * the card still watches (see stillWatched), never because an agent left or switched branch.
 */
export function githubChanges(
  before: PrSnapshot | null,
  view: GithubView | null,
): readonly GithubChange[] {
  const now = prSnapshot(view);
  if (!before || !now || !view) return [];
  const beforeCapped = Object.keys(before).length >= MAX_SNAPSHOT;
  const change = (kind: GithubChangeKind, key: string, p: PrSeen): GithubChange => ({
    kind,
    key,
    title: p.title,
    checks: p.checks,
  });
  const opened = Object.entries(now)
    .filter(([key]) => !(key in before))
    .map(([key, p]) => change('opened', key, p));
  const closed = Object.entries(before)
    .filter(([key, p]) => !(key in now) && stillWatched(key, p, view, beforeCapped))
    .map(([key, p]) => change('closed', key, p));
  const checks = Object.entries(now)
    .filter(([key, p]) => {
      const was = before[key];
      return was !== undefined && was.checks !== p.checks && SETTLED.has(p.checks);
    })
    .map(([key, p]) => change('checks', key, p));
  return [...opened, ...checks, ...closed];
}
