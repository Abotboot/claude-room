/**
 * GitHub in the office, as the server sees it: off unless a data source is given (the CLI
 * passes the gh source only when the user turned the feature on), polled only while pages
 * are open, and sent only to the local page (phones and local tools get the "off" view).
 */
import { githubOff, type GithubView } from '../../shared/github';
import type { RoomState } from '../../shared/state';
import { createGithubPoller, type Clock } from './poller';
import type { GithubSource } from './source';

export interface GithubOptions {
  readonly source: GithubSource;
  readonly clock?: Clock;
  readonly intervalMs?: number;
}

export interface GithubFeed {
  view(): GithubView;
  pageOpened(): void;
  pageClosed(): void;
  close(): void;
}

/** The folders of the main agents still in the room. */
export const agentCwds = (state: RoomState): string[] =>
  Object.values(state.agents)
    .filter((a) => a.parentId === null && a.status !== 'leaving')
    .map((a) => a.cwd);

export function createGithubFeed(
  opts: GithubOptions | null,
  deps: { readonly cwds: () => readonly string[]; readonly onUpdate: (v: GithubView) => void },
): GithubFeed {
  if (!opts) {
    const off = githubOff();
    return { view: () => off, pageOpened: () => {}, pageClosed: () => {}, close: () => {} };
  }
  let pages = 0;
  const poller = createGithubPoller({ ...opts, cwds: deps.cwds, onUpdate: deps.onUpdate });
  return {
    view: () => poller.view(),
    pageOpened: () => poller.setViewers(++pages),
    pageClosed: () => poller.setViewers((pages = Math.max(0, pages - 1))),
    close: () => poller.stop(),
  };
}
