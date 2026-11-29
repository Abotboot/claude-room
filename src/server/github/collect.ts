/**
 * One GitHub poll: open pull requests in the agents' repositories (yours, the ones waiting for
 * your review and the ones for the agents' branches), their CI, and your unread notifications.
 * Everything comes back bounded, cleaned and in the page's shape.
 */
import {
  BRANCH,
  cleanText,
  MAX_NOTE_COUNT,
  MAX_NOTE_TITLES,
  MAX_PRS,
  MAX_REVIEWS,
  prKey,
  safeGithubUrl,
  isRepoSlug,
  type GithubDesk,
  type GithubNote,
  type GithubNotifications,
  type GithubPr,
  type GithubReview,
} from '../../shared/github';
import {
  CheckRunsSchema,
  CombinedStatusSchema,
  NotificationListSchema,
  PullListSchema,
  rollupChecks,
  type CheckRuns,
  type Notification,
  type Pull,
} from './api-schemas';
import type { GithubClient } from './client';
import type { WorkFolder } from './repos';

export interface GithubData {
  readonly prs: GithubPr[];
  readonly reviews: GithubReview[];
  readonly notifications: GithubNotifications | null;
  readonly desks: GithubDesk[];
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

interface RepoPulls {
  readonly repo: string;
  readonly pulls: readonly Pull[];
}

async function pullsOf(client: GithubClient, repo: string): Promise<RepoPulls> {
  const pulls = await client.get(
    `/repos/${repo}/pulls?state=open&per_page=50&sort=updated&direction=desc`,
    PullListSchema,
    { optional: true },
  );
  return { repo, pulls: pulls ?? [] };
}

/** Check runs come in pages of 100; a matrix build can need more than one. */
export const CHECKS_PER_PAGE = 100;
export const MAX_CHECK_PAGES = 3;

async function checkRunsOf(
  client: GithubClient,
  repo: string,
  sha: string,
): Promise<CheckRuns | null> {
  const path = `/repos/${repo}/commits/${sha}/check-runs?per_page=${CHECKS_PER_PAGE}`;
  let runs = await client.get(path, CheckRunsSchema, { optional: true });
  for (let page = 2; runs && page <= MAX_CHECK_PAGES; page += 1) {
    if (runs.check_runs.length >= runs.total_count) break;
    const next = await client.get(`${path}&page=${page}`, CheckRunsSchema, { optional: true });
    if (!next || next.check_runs.length === 0) break;
    // Anything still unread after the last page keeps the rollup from saying "passed".
    runs = { total_count: runs.total_count, check_runs: [...runs.check_runs, ...next.check_runs] };
  }
  return runs;
}

async function checksOf(client: GithubClient, repo: string, sha: string) {
  const [runs, status] = await Promise.all([
    checkRunsOf(client, repo, sha),
    client.get(`/repos/${repo}/commits/${sha}/status`, CombinedStatusSchema, { optional: true }),
  ]);
  return rollupChecks(runs, status);
}

/** A pull request whose branch lives in the repository itself (not a fork). */
const branchIn = (p: Pull, repo: string, branches: ReadonlySet<string>) =>
  !!p.head.repo && same(p.head.repo.full_name, repo) && branches.has(p.head.ref);

function pickPulls(all: readonly RepoPulls[], login: string, folders: readonly WorkFolder[]) {
  const picked: { repo: string; pull: Pull; mine: boolean }[] = [];
  for (const { repo, pulls } of all) {
    const branches = new Set(folders.filter((f) => f.repo === repo).map((f) => f.branch ?? ''));
    for (const pull of pulls) {
      const mine = !!pull.user && same(pull.user.login, login);
      if (mine || branchIn(pull, repo, branches)) picked.push({ repo, pull, mine });
    }
  }
  return picked.slice(0, MAX_PRS);
}

function reviewsFor(all: readonly RepoPulls[], login: string): GithubReview[] {
  const out: GithubReview[] = [];
  for (const { repo, pulls } of all)
    for (const p of pulls) {
      const url = safeGithubUrl(p.html_url);
      const asked = (p.requested_reviewers ?? []).some((r) => same(r.login, login));
      if (asked && url && p.user)
        out.push({
          repo,
          number: p.number,
          title: cleanText(p.title),
          author: cleanText(p.user.login, 100),
          url,
        });
    }
  return out.slice(0, MAX_REVIEWS);
}

/** api.github.com/repos/o/r/pulls/7 → github.com/o/r/pull/7; anything else → the repo page. */
export function notificationUrl(n: Notification): string | null {
  const m = /^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/]+)\/(pulls|issues)\/(\d+)$/.exec(
    n.subject.url ?? '',
  );
  if (m && isRepoSlug(m[1] ?? ''))
    return safeGithubUrl(
      `https://github.com/${m[1]}/${m[2] === 'pulls' ? 'pull' : 'issues'}/${m[3]}`,
    );
  return safeGithubUrl(n.repository.html_url);
}

export function summarizeNotifications(list: readonly Notification[]): GithubNotifications {
  const unread = list.filter((n) => n.unread);
  const latest: GithubNote[] = [];
  for (const n of unread) {
    const url = notificationUrl(n);
    const repo = n.repository.full_name;
    if (url && isRepoSlug(repo)) latest.push({ title: cleanText(n.subject.title), repo, url });
    if (latest.length >= MAX_NOTE_TITLES) break;
  }
  return {
    count: Math.min(unread.length, MAX_NOTE_COUNT),
    more: unread.length > MAX_NOTE_COUNT,
    latest,
  };
}

async function notificationsOf(client: GithubClient): Promise<GithubNotifications | null> {
  // Unread only (GitHub's default); without the notifications scope this is simply skipped.
  // One more than we count, so exactly 50 reads as "50", not "50+".
  const list = await client.get(
    `/notifications?per_page=${MAX_NOTE_COUNT + 1}`,
    NotificationListSchema,
    { optional: true },
  );
  return list ? summarizeNotifications(list) : null;
}

export async function collectGithub(
  client: GithubClient,
  login: string,
  folders: readonly WorkFolder[],
): Promise<GithubData> {
  const repos = [...new Set(folders.map((f) => f.repo))];
  const [all, notifications] = await Promise.all([
    Promise.all(repos.map((r) => pullsOf(client, r))),
    notificationsOf(client),
  ]);
  const picked = pickPulls(all, login, folders);
  const prs: GithubPr[] = [];
  /** Pull requests whose branch is in the repository itself: only these can match a desk. */
  const local = new Set<string>();
  for (const { repo, pull, mine } of picked) {
    const url = safeGithubUrl(pull.html_url);
    const branch = pull.head.ref;
    if (!url || !BRANCH.test(branch)) continue;
    const checks = await checksOf(client, repo, pull.head.sha);
    const title = cleanText(pull.title);
    prs.push({ repo, number: pull.number, title, branch, url, draft: !!pull.draft, mine, checks });
    if (pull.head.repo && same(pull.head.repo.full_name, repo)) local.add(prKey(repo, pull.number));
  }
  const desks: GithubDesk[] = folders.flatMap((f) => {
    if (!f.branch) return [];
    // A fork's PR can share a branch name (say main) with a clone: never link those.
    const pr = prs.find(
      (p) => p.repo === f.repo && p.branch === f.branch && local.has(prKey(p.repo, p.number)),
    );
    return [
      { cwd: f.cwd, repo: f.repo, branch: f.branch, pr: pr ? prKey(pr.repo, pr.number) : null },
    ];
  });
  return { prs, reviews: reviewsFor(all, login), notifications, desks };
}
