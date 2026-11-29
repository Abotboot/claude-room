import { describe, expect, it } from 'vitest';
import { githubOff, type GithubPr, type GithubView } from '../src/shared/github';
import {
  ALL_NOTIFICATIONS,
  CONNECTING,
  deskPrLine,
  githubRackCard,
  mailTrayCard,
  TURN_ON,
  unreadText,
  type GithubCardInput,
} from '../web/src/ui/item-cards-github';
import type { ItemCardModel } from '../web/src/ui/item-card';

const pr = (over: Partial<GithubPr> = {}): GithubPr => ({
  repo: 'octo/app',
  number: 7,
  title: 'Add cart',
  branch: 'feat/cart',
  url: 'https://github.com/octo/app/pull/7',
  draft: false,
  mine: true,
  checks: 'failure',
  ...over,
});

const READY: GithubView = {
  ...githubOff(),
  state: 'ready',
  updatedAt: new Date(2026, 0, 5, 9, 30).getTime(),
  prs: [pr(), pr({ number: 8, mine: false, checks: 'pending', draft: true, title: 'Agent work' })],
  reviews: [
    {
      repo: 'octo/app',
      number: 3,
      title: 'Fix login',
      author: 'pal',
      url: 'https://github.com/octo/app/pull/3',
    },
  ],
  notifications: {
    count: 2,
    more: false,
    latest: [{ title: 'Mentioned', repo: 'octo/app', url: 'https://github.com/octo/app/issues/1' }],
  },
};

const input = (over: Partial<GithubCardInput> = {}): GithubCardInput => ({
  view: READY,
  where: 'local',
  privacy: false,
  ...over,
});

const text = (c: ItemCardModel) => JSON.stringify(c);

describe('GitHub rack card', () => {
  it('explains how to turn it on when it is off', () => {
    const c = githubRackCard(input({ view: githubOff() }));
    expect(c.lead).toMatch(/off/);
    expect(text(c)).toContain(TURN_ON);
  });

  it('says it is connecting, not off, while the page has no view yet', () => {
    for (const make of [githubRackCard, mailTrayCard]) {
      const c = make(input({ view: null }));
      expect(c.lead).toBe(CONNECTING);
      expect(text(c)).not.toContain(TURN_ON);
    }
  });

  it('never shows data on a phone or in the demo', () => {
    expect(githubRackCard(input({ where: 'phone' })).lead).toMatch(/stay on the computer/);
    expect(mailTrayCard(input({ where: 'phone' })).lead).toMatch(/stay on the computer/);
    expect(text(githubRackCard(input({ where: 'demo' })))).not.toContain('Add cart');
  });

  it('hides titles and repos in privacy mode', () => {
    const c = githubRackCard(input({ privacy: true }));
    expect(c.lead).toBe('Hidden in privacy mode.');
    expect(text(c)).not.toContain('Add cart');
    expect(text(mailTrayCard(input({ privacy: true })))).not.toContain('Mentioned');
  });

  it('says what is wrong while loading or unavailable', () => {
    const loading = { ...githubOff(), state: 'loading' as const };
    expect(githubRackCard(input({ view: loading })).lead).toBe('Asking GitHub…');
    const missing = {
      ...githubOff(),
      state: 'unavailable' as const,
      message: 'Run: gh auth login',
    };
    expect(githubRackCard(input({ view: missing })).lead).toBe('Run: gh auth login');
  });

  it('lists your pull requests, agent branches and reviews, as github.com links', () => {
    const c = githubRackCard(input());
    expect(c.lead).toMatch(/^Red light: some checks failed\. Updated 09:30\.$/);
    const [mine, agents, reviews] = c.sections;
    expect(mine?.rows[0]).toEqual({
      text: '#7 Add cart',
      note: 'checks failed · octo/app',
      href: 'https://github.com/octo/app/pull/7',
    });
    expect(agents?.heading).toBe("Agents' branches");
    expect(agents?.rows[0]?.text).toBe('#8 Agent work (draft)');
    expect(reviews?.rows[0]?.note).toBe('pal · octo/app');
  });

  it('leaves out the agents section when there is none', () => {
    const c = githubRackCard(input({ view: { ...READY, prs: [], reviews: [] } }));
    expect(c.sections.map((s) => s.heading)).toEqual([
      'Your pull requests',
      'Waiting for your review',
    ]);
    expect(c.lead).toBe('No checks to show. Updated 09:30.');
  });
});

describe('Mail tray card', () => {
  it('counts unread notifications and links to GitHub', () => {
    const c = mailTrayCard(input());
    expect(c.lead).toBe('2 unread notifications.');
    expect(c.sections[0]?.rows[0]?.href).toBe('https://github.com/octo/app/issues/1');
    expect(c.sections[1]?.rows[0]?.href).toBe(ALL_NOTIFICATIONS);
  });

  it('words the count plainly', () => {
    const one = { ...READY, notifications: { count: 1, more: false, latest: [] } };
    const many = { ...READY, notifications: { count: 50, more: true, latest: [] } };
    const none = { ...READY, notifications: { count: 0, more: false, latest: [] } };
    expect(unreadText(one)).toBe('1 unread notification.');
    expect(unreadText(many)).toBe('50+ unread notifications.');
    expect(unreadText(none)).toBe('Nothing unread.');
    expect(unreadText(githubOff())).toBeNull();
  });

  it('says how to share notifications when GitHub did not', () => {
    const c = mailTrayCard(input({ view: { ...READY, notifications: null } }));
    expect(c.lead).toMatch(/gh auth refresh -s notifications/);
  });

  it('explains how to turn it on when it is off', () => {
    expect(text(mailTrayCard(input({ view: githubOff() })))).toContain(TURN_ON);
  });
});

describe('desk card pull request line', () => {
  it('shows the check state of the agent’s branch', () => {
    expect(deskPrLine(pr())).toEqual({
      text: 'Pull request #7: checks failed',
      url: 'https://github.com/octo/app/pull/7',
    });
    expect(deskPrLine(null)).toBeNull();
  });
});
