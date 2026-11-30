import { createApprover, type Approver } from '../net/approver';
import { createPageToken, type PageToken } from '../net/page-token';
import type { Director } from '../scene/Director';
import { hasEmployeeFrame } from '../scene/office-look';
import { Sidebar } from '../ui/sidebar';
import { mountWorlds, type MountedWorlds } from '../worlds/mountWorlds';
import type { Base } from './context';
import type { Props } from './people';

export interface Side {
  readonly pageFetch: (url: string, init?: RequestInit) => Promise<Response>;
  readonly pageToken: PageToken;
  readonly approver: Approver | null;
  readonly sidebar: Sidebar;
}

/** The sidebar, and Allow / Deny clicks on this computer. */
export function wireSide({ page }: Base, select: (id: string) => void): Side {
  // Phones are read-only: they never get an approver (the server refuses them anyway).
  const pageFetch = (url: string, init?: RequestInit) => fetch(url, init);
  // One page token for both: Allow / Deny clicks and messages to agents (this computer only).
  const pageToken = createPageToken(pageFetch);
  const approver = page.phone.phone ? null : createApprover(pageFetch, pageToken);
  const sidebar = new Sidebar(select, (target, decision) =>
    approver ? approver.decide(target, decision) : Promise.resolve('error'),
  );
  return { pageFetch, pageToken, approver, sidebar };
}

/** Office worlds: Classic (the painted office) or a world drawn from a recipe. */
export function wireWorlds(
  b: Base,
  parts: { director: Director; sidebar: Sidebar; github: Props['github'] },
  applyExtras: () => void,
): MountedWorlds {
  const { page, st, s, late } = b;
  const worlds = mountWorlds({
    office: st.office,
    scene: st.scene,
    director: parts.director,
    sprites: st.sprites,
    sidebar: parts.sidebar,
    whiteboard: st.whiteboard,
    github: parts.github?.props ?? null,
    overlay: page.view.overlay,
    phone: page.phone.phone,
    changed: (classic, window) => {
      s.windowClassic = window;
      applyExtras();
      late.mounted?.setLayers(classic ? s.sceneLayers : []);
      late.portrait?.setFramed(classic && hasEmployeeFrame(s.sceneLayers));
      late.level?.sync();
      if (s.latest) late.rooms?.show(s.latest);
    },
  });
  s.windowClassic = worlds.classicWindow();
  late.worldFx = worlds.fx;
  applyExtras();
  return worlds;
}

/**
 * Allow / Deny only on the live office with full detail: never on a phone, in privacy mode
 * (the detail is hidden) or during replay (the scene is not the present).
 */
export function wireApprovals(
  { s, late }: Base,
  { director, sidebar, approver }: { director: Director } & Side,
): () => void {
  // The bubble never allows: Review brings the boss to the full request on the card.
  const onBubble = (id: string, choice: 'review' | 'deny') =>
    choice === 'review' ? sidebar.review() : void sidebar.decide('deny', id);
  const shown = () => (approver && !late.approvalsHidden() ? s.approvals : []);
  const refreshApprovals = () => {
    const visible = shown();
    sidebar.setApprovals(visible);
    director.setApprovals(visible, s.cardApproval, onBubble);
    late.mounted?.items.refresh();
  };
  sidebar.onCardChange((id) => {
    s.cardApproval = id;
    director.setApprovals(shown(), s.cardApproval, onBubble);
  });
  return refreshApprovals;
}
