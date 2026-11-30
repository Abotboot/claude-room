import { WORKFLOW_ITEM } from '../scene/hotspots';
import { mountAway } from '../ui/mountAway';
import { mountPalette } from '../ui/mountPalette';
import { hidden, type Base } from './context';
import type { Config } from './config';
import type { ItemParts } from './items';

/** "While you were away": the live office on this computer only (no kiosk, overlay, phone, demo). */
export function wireAway(b: Base, p: ItemParts): void {
  const { page, s, late } = b;
  const { view, phone } = page;
  if (view.overlay || view.kiosk || phone.phone || page.demo) return;
  const { talk } = p.panels;
  const { pick } = p.people;
  late.away = mountAway({
    host: page.stage,
    privacy: () => hidden(b),
    agents: () => (s.liveState ? Object.values(s.liveState.agents) : []),
    github: () => p.props.github?.view() ?? null,
    costToday: () => s.costTodayUsd,
    canOpenAgent: (a) => !!s.latest?.agents[a.id] || (!!talk && !s.privacy),
    openAgent: (a) => {
      if (s.latest?.agents[a.id]) return pick(a.id);
      if (talk && !s.privacy) talk.open(a.sessionId, a.name, a.sub);
    },
    openGithub: () => {
      const spot = late.mounted?.items.list.find((x) => x.id === 'github-rack');
      return spot ? () => late.mounted?.items.open(spot) : null;
    },
    openStats: () => void p.stats.statsPanel.open(),
  });
}

/** Ctrl+K / Cmd+K and "?": not on the wall display or the stream overlay (no controls there). */
export function wirePalette(b: Base, p: ItemParts, { budget, games }: Config): void {
  const { page, s, late } = b;
  if (page.view.overlay || page.view.kiosk) return;
  const { away, mounted, level } = late;
  const { paper } = p.props;
  mountPalette({
    agents: () => (s.latest ? Object.values(s.latest.agents) : []),
    monitor: p.people.pick,
    conversation: p.panels.talkFor,
    items: () => late.mounted?.items.list ?? [],
    openItem: (spot) => late.mounted?.items.open(spot),
    controls: !page.phone.phone,
    away: away ? () => late.away?.open() : null,
    workflow: mounted ? () => late.mounted?.items.open(WORKFLOW_ITEM) : null,
    insights: p.stats.openWeek,
    budget: page.phone.phone ? null : () => budget.guard.focus(),
    level: level?.open ?? null,
    morning: () => paper?.openMorning ?? null,
    shop: () => games.shop(),
    arcade: () => games.arcade(),
    puzzle: () => games.puzzle(),
  });
}
