import type { Agent, RoomState } from '../../../src/shared/state';
import { MAX_BODY, noticeText, type Notice, type NoticePlan, type NotifyContext } from './notify';

/**
 * Pure rules for the "an agent looks stuck" browser notification. Same rules as the wait
 * notice: the bell must be on, permission granted and the tab hidden; one notice per stuck
 * spell (agent and reason). A spell first seen while the tab is visible counts as seen.
 */

export const stuckKey = (a: Agent): string => `stuck:${a.id}:${a.stuck?.reason ?? ''}`;

const cap = (text: string): string =>
  text.length <= MAX_BODY ? text : `${text.slice(0, MAX_BODY - 1).trimEnd()}…`;

/** Notification text for one stuck agent. Privacy mode keeps the reason, never the names. */
export function stuckNoticeFor(a: Agent, privacy: boolean): Notice {
  const why = a.stuck ? (privacy ? a.stuck.plain : noticeText(a.stuck.text)) : '';
  return { tag: stuckKey(a), title: 'Claude Room', body: cap(`${a.name} looks stuck: ${why}`) };
}

export function planStuckNotices(
  state: RoomState,
  ctx: NotifyContext & { readonly alerts: boolean },
  seen: ReadonlySet<string>,
): NoticePlan {
  const stuck = Object.values(state.agents).filter((a) => a.stuck !== null);
  const live = new Set(stuck.map(stuckKey));
  // Keys that cleared are forgotten, so a new stuck spell later notifies again.
  const kept = [...seen].filter((k) => live.has(k));
  const due = stuck.filter((a) => !seen.has(stuckKey(a)));
  const canSend = ctx.alerts && ctx.enabled && ctx.permission === 'granted' && ctx.hidden;
  const consumed = canSend || !ctx.hidden ? due.map(stuckKey) : [];
  return {
    notices: canSend ? due.map((a) => stuckNoticeFor(a, ctx.privacy)) : [],
    seen: new Set([...kept, ...consumed]),
  };
}
