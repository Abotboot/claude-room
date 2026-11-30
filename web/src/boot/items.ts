import { emptyProgress } from '../../../src/shared/achievements';
import { formatUsd } from '../../../src/shared/pricing';
import type { ReplayMode } from '../replay/ReplayMode';
import type { ItemsActions, ItemsView } from '../ui/OfficeItems';
import { mountItems, windowView } from '../ui/mountItems';
import { loadChoice } from '../ui/theme';
import type { MountedWorlds } from '../worlds/mountWorlds';
import { hidden, type Base } from './context';
import type { Look } from './look';
import type { Panels } from './panels';
import type { People, Props } from './people';
import type { Shown, Stats } from './show';
import type { Side } from './side';

export interface ItemParts {
  readonly people: People;
  readonly props: Props;
  readonly side: Side;
  readonly panels: Panels;
  readonly look: Look;
  readonly stats: Stats;
  readonly shown: Shown;
  readonly worlds: MountedWorlds;
  readonly replay: ReplayMode;
}

function noHistory({ page }: Base): string | null {
  if (page.phone.phone) return 'Past days stay on the computer running the office.';
  return page.demo ? 'The demo has no history.' : null;
}

function itemsView(b: Base, p: ItemParts): ItemsView {
  const { page, st, s, late } = b;
  const { officeLook } = p.look;
  const { approver } = p.side;
  const { paper, github, workflow } = p.props;
  const { statsPanel, insights } = p.stats;
  return {
    state: () => s.roomState,
    approvals: () => (approver && !late.approvalsHidden() ? s.approvals : []),
    privacy: () => hidden(b),
    hideNames: p.shown.named,
    readOnly: page.view.kiosk || page.phone.phone,
    noHistory: noHistory(b),
    lighting: loadChoice,
    theme: () => s.shownTheme,
    raining: () => st.rain.visible,
    season: () => officeLook.currentSeason,
    focus: () => s.focus,
    wander: () => !s.focus && !s.inReplay,
    cost: () => (s.costTodayUsd === null ? null : formatUsd(s.costTodayUsd)),
    progress: () => p.panels.achievements?.progress ?? emptyProgress(),
    posters: () => officeLook.postersOn,
    plant: (spot) => officeLook.plantAt(spot),
    picture: () =>
      windowView(st.app, st.world, [st.bubbles, ...(late.mounted ? [late.mounted.layer] : [])]),
    // Esc closes the dialog on top (monitor, newspaper, stats) before the card under it.
    escBlocked: () =>
      p.people.monitor.isOpen || !!paper?.isOpen || statsPanel.isOpen || !!insights?.isOpen,
    github: () => github?.view() ?? null,
    githubWhere: page.phone.phone ? 'phone' : page.demo ? 'demo' : 'local',
    workflows: () => workflow?.boards() ?? [],
  };
}

function itemsActions({ st, s, late }: Base, p: ItemParts): ItemsActions {
  const { officeLook } = p.look;
  return {
    opened: () => {
      if (s.focusDesk !== null) late.zoomDesk(null);
    },
    select: (id) => st.whiteboard.onOpen(id),
    review: () => p.side.sidebar.review(),
    paper: (weeksBack) => p.props.paper?.open(weeksBack),
    replay: () => void p.replay.enter(),
    stats: () => void p.stats.statsPanel.open(),
    setPosters: (on) => officeLook.setPosters(on),
    setPlant: (spot, plant) => officeLook.setPlant(spot, plant),
  };
}

/** The clickable office: every item opens a card (not in the stream overlay). */
export function wireItems(b: Base, p: ItemParts): void {
  const { page, st, s } = b;
  if (page.view.overlay) return;
  const mounted = mountItems(page.stage, itemsView(b, p), itemsActions(b, p));
  b.late.mounted = mounted;
  // Under the whiteboard: while a list is pinned up, clicking it still picks its owner and
  // shows the Tasks panel; the Whiteboard card opens from its frame and the Items menu.
  st.scene.addChildAt(mounted.layer, st.scene.getChildIndex(st.whiteboard));
  mounted.setLayers(p.worlds.classic() ? s.sceneLayers : []);
  const items = mounted.items;
  window.setInterval(() => items.refresh(), 5_000);
}
