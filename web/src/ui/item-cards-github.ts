/**
 * Cards for GitHub in the office: the rack (your pull requests and their checks, reviews
 * waiting for you) and the mail tray (unread notifications). Pure. Titles and branch names come
 * from GitHub, so they are plain text rows; links are github.com only (checked again when drawn).
 */
import { CHECK_TEXT, rackLights, type GithubPr, type GithubView } from '../../../src/shared/github';
import { card, clockTime, type CardRow, type CardSection, type ItemCardModel } from './item-card';

/** Where the page runs: this computer, a phone on the Wi-Fi, or the made-up demo office. */
export type GithubWhere = 'local' | 'phone' | 'demo';

export interface GithubCardInput {
  readonly view: GithubView | null;
  readonly where: GithubWhere;
  readonly privacy: boolean;
}

export const TURN_ON = 'npx claude-room install --github';
export const CONNECTING = 'Connecting to the office…';
export const ALL_NOTIFICATIONS = 'https://github.com/notifications';
const RACK = 'GitHub rack';
const TRAY = 'Mail tray';

const turnOn = (title: string, what: string): ItemCardModel =>
  card(title, {
    lead: `GitHub in the office is off. ${what}`,
    sections: [
      {
        heading: 'Turn it on',
        rows: [
          { text: TURN_ON },
          { text: 'Then restart Claude Room.' },
          { text: 'It uses your GitHub CLI login (gh) and asks GitHub every 3 minutes.' },
        ],
      },
    ],
  });

/** The card for anything but a ready, visible feed; null when the data can be shown. */
function notReady(title: string, what: string, input: GithubCardInput): ItemCardModel | null {
  const { view, where, privacy } = input;
  if (where === 'phone')
    return card(title, { lead: 'GitHub details stay on the computer running the office.' });
  if (where === 'demo') return card(title, { lead: 'The demo does not connect to GitHub.' });
  // No view yet: the page is (re)connecting; only the server's own "off" means it is off.
  if (!view) return card(title, { lead: CONNECTING });
  if (view.state === 'off') return turnOn(title, what);
  if (view.state === 'unavailable')
    return card(title, { lead: view.message ?? 'GitHub is not available right now.' });
  if (view.state === 'loading') return card(title, { lead: view.message ?? 'Asking GitHub…' });
  if (privacy) return card(title, { lead: 'Hidden in privacy mode.' });
  return null;
}

const prRow = (p: GithubPr): CardRow => ({
  text: `#${p.number} ${p.title}${p.draft ? ' (draft)' : ''}`,
  note: `${CHECK_TEXT[p.checks]} · ${p.repo}`,
  href: p.url,
});

const LEAD: Readonly<Record<ReturnType<typeof rackLights>, string>> = {
  failure: 'Red light: some checks failed.',
  pending: 'Amber light: checks are still running.',
  success: 'Green light: every check passed.',
  none: 'No checks to show.',
  off: '',
};

const footer = (view: GithubView): string =>
  [view.updatedAt ? `Updated ${clockTime(view.updatedAt)}.` : '', view.message ?? '']
    .filter(Boolean)
    .join(' ');

export function githubRackCard(input: GithubCardInput): ItemCardModel {
  const early = notReady(RACK, 'Its lights show the checks on your pull requests.', input);
  if (early || !input.view) return early ?? turnOn(RACK, '');
  const view = input.view;
  const mine = view.prs.filter((p) => p.mine);
  const agents = view.prs.filter((p) => !p.mine);
  const sections: CardSection[] = [
    { heading: 'Your pull requests', rows: mine.map(prRow), empty: 'No open pull requests.' },
    ...(agents.length > 0 ? [{ heading: "Agents' branches", rows: agents.map(prRow) }] : []),
    {
      heading: 'Waiting for your review',
      rows: view.reviews.map((r) => ({
        text: `#${r.number} ${r.title}`,
        note: `${r.author} · ${r.repo}`,
        href: r.url,
      })),
      empty: 'Nothing waiting for you.',
    },
  ];
  const lead = [LEAD[rackLights(view)], footer(view)].filter(Boolean).join(' ');
  return card(RACK, { lead, sections });
}

/** "3 unread", "50+ unread" or "Nothing unread". */
export function unreadText(view: GithubView | null): string | null {
  const n = view?.state === 'ready' ? view.notifications : null;
  if (!n) return null;
  if (n.count === 0) return 'Nothing unread.';
  return `${n.count}${n.more ? '+' : ''} unread ${n.count === 1 && !n.more ? 'notification' : 'notifications'}.`;
}

export function mailTrayCard(input: GithubCardInput): ItemCardModel {
  const early = notReady(TRAY, 'The tray shows how many GitHub notifications are unread.', input);
  if (early || !input.view) return early ?? turnOn(TRAY, '');
  const n = input.view.notifications;
  if (!n)
    return card(TRAY, {
      lead: 'GitHub did not share your notifications. Run: gh auth refresh -s notifications',
    });
  const rows: CardRow[] = n.latest.map((note) => ({
    text: note.title,
    note: note.repo,
    href: note.url,
  }));
  return card(TRAY, {
    lead: unreadText(input.view) ?? '',
    sections: [
      { heading: 'Latest', rows, empty: 'Nothing new.' },
      {
        heading: 'On GitHub',
        rows: [{ text: 'All notifications', href: ALL_NOTIFICATIONS }],
      },
    ],
  });
}

/** The desk card's line for an agent's branch: "Pull request #7: checks failed". */
export function deskPrLine(pr: GithubPr | null): { text: string; url: string } | null {
  if (!pr) return null;
  return { text: `Pull request #${pr.number}: ${CHECK_TEXT[pr.checks]}`, url: pr.url };
}
