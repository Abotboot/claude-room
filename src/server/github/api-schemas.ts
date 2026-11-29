/**
 * The parts of GitHub's REST answers we read, checked with zod before anything is used.
 * Unknown fields are dropped; a malformed answer is an error, never half-used.
 */
import { z } from 'zod';
import type { CheckState } from '../../shared/github';
import { combineChecks } from '../../shared/github';

const Login = z.string().min(1).max(100);

export const UserSchema = z.object({ login: Login });

const RepoBrief = z.object({ full_name: z.string().max(200) }).nullable();

export const PullSchema = z.object({
  number: z.number().int().positive(),
  title: z.string().max(2000),
  html_url: z.string().max(500),
  draft: z.boolean().optional(),
  user: z.object({ login: Login }).nullable(),
  head: z.object({
    ref: z.string().max(500),
    sha: z.string().regex(/^[0-9a-f]{40}$/),
    repo: RepoBrief,
  }),
  requested_reviewers: z
    .array(z.object({ login: Login }))
    .max(100)
    .optional(),
});
export type Pull = z.infer<typeof PullSchema>;
export const PullListSchema = z.array(PullSchema).max(100);

const CONCLUSIONS = [
  'success',
  'failure',
  'neutral',
  'cancelled',
  'skipped',
  'timed_out',
  'action_required',
  'stale',
  'startup_failure',
] as const;

export const CheckRunsSchema = z.object({
  total_count: z.number().int().min(0),
  check_runs: z
    .array(
      z.object({
        status: z.string().max(40),
        conclusion: z.enum(CONCLUSIONS).nullable(),
      }),
    )
    .max(100),
});
export type CheckRuns = z.infer<typeof CheckRunsSchema>;

export const CombinedStatusSchema = z.object({
  state: z.enum(['success', 'pending', 'failure', 'error']),
  total_count: z.number().int().min(0),
});
export type CombinedStatus = z.infer<typeof CombinedStatusSchema>;

export const NotificationSchema = z.object({
  unread: z.boolean(),
  subject: z.object({
    title: z.string().max(2000),
    url: z.string().max(500).nullable(),
    type: z.string().max(60),
  }),
  repository: z.object({ full_name: z.string().max(200), html_url: z.string().max(500) }),
});
export type Notification = z.infer<typeof NotificationSchema>;
export const NotificationListSchema = z.array(NotificationSchema).max(100);

const FAILED = new Set(['failure', 'cancelled', 'timed_out', 'action_required', 'startup_failure']);

/** One check run: still running (queued, in progress, waiting), failed, or fine. */
function runState(run: CheckRuns['check_runs'][number]): CheckState {
  if (run.status !== 'completed' || run.conclusion === null) return 'pending';
  return FAILED.has(run.conclusion) ? 'failure' : 'success';
}

/**
 * Check runs (GitHub Actions and apps) and commit statuses (older CI) as one state. When GitHub
 * has more runs than we read, an unread one may have failed or still be running, so a partial
 * list is never reported as all passed.
 */
export function rollupChecks(runs: CheckRuns | null, status: CombinedStatus | null): CheckState {
  const states: CheckState[] = (runs?.check_runs ?? []).map(runState);
  if (status && status.total_count > 0) {
    states.push(
      status.state === 'success' ? 'success' : status.state === 'pending' ? 'pending' : 'failure',
    );
  }
  const partial = !!runs && runs.total_count > runs.check_runs.length;
  return combineChecks(partial ? [...states, 'pending'] : states);
}
