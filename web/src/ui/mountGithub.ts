import type { Container } from 'pixi.js';
import { prForCwd, rackLights, type GithubPr, type GithubView } from '../../../src/shared/github';
import { GithubProps } from '../scene/GithubProps';

export interface MountedGithub {
  readonly props: GithubProps;
  /** The latest feed (null until one arrives, or after the connection drops). */
  view(): GithubView | null;
  set(view: GithubView | null): void;
  /** The pull request of the branch checked out in this folder, if known. */
  prFor(cwd: string): GithubPr | null;
  /** For the end-to-end tests: what the props show. */
  snapshot(): { lights: string; unread: number | null };
}

/** GitHub in the office: the rack and the mail tray, drawn in the scene under the people. */
export function mountGithub(scene: Container, under: Container): MountedGithub {
  const props = new GithubProps();
  scene.addChildAt(props, scene.getChildIndex(under));
  let current: GithubView | null = null;
  return {
    props,
    view: () => current,
    set(view) {
      current = view;
      props.setLights(rackLights(view));
      const n = view?.state === 'ready' ? view.notifications : null;
      props.setUnread(n ? n.count : null, n?.more ?? false);
    },
    prFor: (cwd) => prForCwd(current, cwd),
    snapshot: () => ({ lights: props.lightState, unread: props.unreadCount }),
  };
}
