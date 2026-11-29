/**
 * GitHub in the office (opt-in): what the page is told about your pull requests, review
 * requests and notifications, and the pure rules that turn GitHub's answers into it.
 * The server builds a GithubView; the page validates it again before drawing anything.
 */
import { z } from 'zod';

/** One rolled-up CI state: every check passed, some still run, any failed, or none exist. */
export const CHECK_STATES = ['success', 'pending', 'failure', 'none'] as const;
export type CheckState = (typeof CHECK_STATES)[number];

export const MAX_TITLE = 200;
export const MAX_BRANCH = 255;
export const MAX_PRS = 20;
export const MAX_REVIEWS = 20;
export const MAX_NOTE_TITLES = 5;
export const MAX_DESKS = 20;
export const MAX_CWD = 1024;
/** Unread notifications are counted up to this many; more shows as "50+". */
export const MAX_NOTE_COUNT = 50;

/** github.com owners: letters, digits and single hyphens, at most 39 characters. */
export const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
/** Repository names: letters, digits, dot, dash and underscore; never "." or "..". */
export const REPO_NAME = /^(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/;
/** "owner/repo", both parts checked as above. */
export const isRepoSlug = (s: string): boolean => {
  const [owner, repo, extra] = s.split('/');
  return extra === undefined && !!owner && !!repo && OWNER.test(owner) && REPO_NAME.test(repo);
};
/** A git branch name we are willing to show and match (no spaces, no control characters). */
export const BRANCH = /^(?!HEAD$)(?!.*\.\.)[A-Za-z0-9._/+-]{1,255}$/;

/** Only links into github.com itself, over https, may become a link on the page. */
export function safeGithubUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'github.com') return null;
  if (url.username || url.password || url.port) return null;
  return url.href.startsWith('https://github.com/') ? url.href : null;
}

/** Control, bidi and zero-width characters (code point ranges): shown as a space. */
const HIDDEN: readonly (readonly [number, number])[] = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2066, 0x2069],
  [0xfeff, 0xfeff],
];
const hidden = (ch: string): boolean => {
  const c = ch.codePointAt(0) ?? 0;
  return HIDDEN.some(([lo, hi]) => c >= lo && c <= hi);
};
/** Untrusted text from GitHub, made safe to show as plain text: no controls, capped. */
export const cleanText = (s: string, max = MAX_TITLE): string => {
  const flat = Array.from(s, (ch) => (hidden(ch) ? ' ' : ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

const Text = z.string().max(MAX_TITLE * 2);
const Url = z.string().refine((u) => safeGithubUrl(u) === u, 'not a github.com link');
const Slug = z.string().refine(isRepoSlug, 'bad repo');

export const GithubPrSchema = z.object({
  repo: Slug,
  number: z.number().int().positive(),
  title: Text,
  branch: z.string().regex(BRANCH),
  url: Url,
  draft: z.boolean(),
  mine: z.boolean(),
  checks: z.enum(CHECK_STATES),
});
export type GithubPr = z.infer<typeof GithubPrSchema>;

export const GithubReviewSchema = z.object({
  repo: Slug,
  number: z.number().int().positive(),
  title: Text,
  author: z.string().max(100),
  url: Url,
});
export type GithubReview = z.infer<typeof GithubReviewSchema>;

export const GithubNoteSchema = z.object({
  title: Text,
  repo: Slug,
  url: Url,
});
export type GithubNote = z.infer<typeof GithubNoteSchema>;

export const GithubNotificationsSchema = z.object({
  count: z.number().int().min(0).max(MAX_NOTE_COUNT),
  more: z.boolean(),
  latest: z.array(GithubNoteSchema).max(MAX_NOTE_TITLES),
});
export type GithubNotifications = z.infer<typeof GithubNotificationsSchema>;

/** Which pull request (repo#number) the branch an agent works on belongs to. */
export const GithubDeskSchema = z.object({
  cwd: z.string().min(1).max(MAX_CWD),
  repo: Slug,
  branch: z.string().regex(BRANCH),
  pr: z.string().max(140).nullable(),
});
export type GithubDesk = z.infer<typeof GithubDeskSchema>;

/**
 * off: the feature is not turned on. loading: first fetch running. ready: data shown.
 * unavailable: turned on but gh is missing or not logged in (message says how to fix it).
 */
export const GITHUB_STATES = ['off', 'loading', 'ready', 'unavailable'] as const;
export type GithubState = (typeof GITHUB_STATES)[number];

export const GithubViewSchema = z.object({
  state: z.enum(GITHUB_STATES),
  message: z.string().max(400).nullable(),
  updatedAt: z.number().nullable(),
  prs: z.array(GithubPrSchema).max(MAX_PRS * 2),
  reviews: z.array(GithubReviewSchema).max(MAX_REVIEWS),
  notifications: GithubNotificationsSchema.nullable(),
  desks: z.array(GithubDeskSchema).max(MAX_DESKS),
});
export type GithubView = z.infer<typeof GithubViewSchema>;

export const githubOff = (): GithubView => ({
  state: 'off',
  message: null,
  updatedAt: null,
  prs: [],
  reviews: [],
  notifications: null,
  desks: [],
});

/** Validates a feed message; anything malformed is dropped, never drawn. */
export function parseGithubView(raw: unknown): GithubView | null {
  const r = GithubViewSchema.safeParse(raw);
  return r.success ? r.data : null;
}

export const prKey = (repo: string, number: number): string => `${repo}#${number}`;

/** Several CI states as one: any failure wins, then anything still running, then success. */
export function combineChecks(states: readonly CheckState[]): CheckState {
  if (states.includes('failure')) return 'failure';
  if (states.includes('pending')) return 'pending';
  if (states.includes('success')) return 'success';
  return 'none';
}

/** What the rack's lights show: the CI of every pull request on the card, or 'off'. */
export type RackLights = CheckState | 'off';

export function rackLights(view: GithubView | null): RackLights {
  if (!view || view.state !== 'ready') return 'off';
  return combineChecks(view.prs.map((p) => p.checks));
}

/** The pull request for the branch checked out in this folder, if GitHub knows one. */
export function prForCwd(view: GithubView | null, cwd: string): GithubPr | null {
  if (!view || view.state !== 'ready') return null;
  const desk = view.desks.find((d) => d.cwd === cwd);
  if (!desk?.pr) return null;
  return view.prs.find((p) => prKey(p.repo, p.number) === desk.pr) ?? null;
}

export const CHECK_TEXT: Readonly<Record<CheckState, string>> = {
  success: 'checks passed',
  pending: 'checks running',
  failure: 'checks failed',
  none: 'no checks',
};
