import type { ToolDetail } from '../../../src/shared/detail';
import type { Agent } from '../../../src/shared/state';
import { screenLines, type Screen } from './screen';

const PRIVATE: Screen = {
  title: 'Privacy mode',
  subtitle: 'code is hidden',
  lines: [{ op: 'note', text: 'Privacy mode is on, so code and commands stay hidden.' }],
};
const EMPTY: Screen = {
  title: 'Nothing on screen yet',
  subtitle: 'no code so far',
  lines: [{ op: 'note', text: 'This agent has not edited a file or run a command yet.' }],
};

/** The detail is the agent's *last* edit or command; it can be older than what it does now. */
const LAST: Record<ToolDetail['kind'], string> = {
  edit: 'last edit',
  write: 'last file written',
  bash: 'last command',
};

/** What the monitor shows for an agent. Privacy always wins. Pure, so it is unit tested. */
export function monitorScreen(agent: Pick<Agent, 'detail'>, isPrivate: boolean): Screen {
  if (isPrivate) return PRIVATE;
  if (!agent.detail) return EMPTY;
  const s = screenLines(agent.detail);
  return { ...s, subtitle: `${LAST[agent.detail.kind]} · ${s.subtitle}` };
}

/** The monitor's "why it looks stuck" line, or null. Privacy keeps the reason, never the names. */
export function stuckLine(agent: Pick<Agent, 'stuck'>, isPrivate: boolean): string | null {
  if (!agent.stuck) return null;
  return `Looks stuck: ${isPrivate ? agent.stuck.plain : agent.stuck.text}`;
}

export type MonitorKey = 'close' | 'tab';

export const monitorKey = (key: string): MonitorKey | null =>
  key === 'Escape' ? 'close' : key === 'Tab' ? 'tab' : null;

/**
 * Focus trap: given the focused item's index (-1 when outside the dialog), the index to
 * move focus to, or null to let the browser handle Tab normally.
 */
export function focusStep(active: number, count: number, back: boolean): number | null {
  if (count === 0) return null;
  const last = count - 1;
  if (active < 0) return back ? last : 0;
  if (back && active === 0) return last;
  if (!back && active === last) return 0;
  return null;
}
