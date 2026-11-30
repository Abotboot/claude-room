/**
 * GitHub while you were away: the pull requests seen last time, compared with now. GitHub
 * state is not in the event history, so the page keeps a small snapshot when you leave. Pure.
 */
import { z } from 'zod';
import { CHECK_STATES, cleanText, prKey, type CheckState, type GithubView } from './github';

const MAX_SNAPSHOT = 40;
const MAX_SNAPSHOT_TITLE = 120;

export interface PrSeen {
  readonly title: string;
  readonly checks: CheckState;
}

/** Pull requests by repo#number, as they were when you last looked. */
export type PrSnapshot = Readonly<Record<string, PrSeen>>;

const SnapshotSchema = z
  .record(
    z.string().max(200),
    z.object({ title: z.string().max(MAX_SNAPSHOT_TITLE * 2), checks: z.enum(CHECK_STATES) }),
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
        { title: cleanText(p.title, MAX_SNAPSHOT_TITLE), checks: p.checks },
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

/**
 * New pull requests, ones gone from the list (merged or closed) and checks that finished
 * with a new result. Nothing when either side is unknown.
 */
export function githubChanges(
  before: PrSnapshot | null,
  now: PrSnapshot | null,
): readonly GithubChange[] {
  if (!before || !now) return [];
  const opened = Object.entries(now)
    .filter(([key]) => !(key in before))
    .map(([key, p]): GithubChange => ({ kind: 'opened', key, ...p }));
  const closed = Object.entries(before)
    .filter(([key]) => !(key in now))
    .map(([key, p]): GithubChange => ({ kind: 'closed', key, ...p }));
  const checks = Object.entries(now)
    .filter(([key, p]) => {
      const was = before[key];
      return was !== undefined && was.checks !== p.checks && SETTLED.has(p.checks);
    })
    .map(([key, p]): GithubChange => ({ kind: 'checks', key, ...p }));
  return [...opened, ...checks, ...closed];
}
