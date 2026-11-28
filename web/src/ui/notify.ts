import type { Agent, RoomState } from '../../../src/shared/state';

/** Pure rules for the "someone waits for the boss" browser notification and favicon badge. */

export const WAIT_NOTIFY_MS = 30_000;
export const MAX_BODY = 140;
const MASK = '•••';

export type PermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export interface NotifyContext {
  readonly enabled: boolean;
  readonly hidden: boolean;
  readonly permission: PermissionState;
  readonly privacy: boolean;
}

export interface Notice {
  readonly tag: string;
  readonly title: string;
  readonly body: string;
}

export interface NoticePlan {
  readonly notices: readonly Notice[];
  /** Keys of waits that were already notified (or seen on screen); pass back next time. */
  readonly seen: ReadonlySet<string>;
}

const SECRET_PATTERNS: readonly RegExp[] = [
  // KEY=value, token: value, password=value (keeps the name, hides the value).
  /\b([A-Za-z_]*(?:key|token|secret|password|passwd|pwd|auth)[A-Za-z_]*)(\s*[=:]\s*)\S+/gi,
  /\bBearer\s+\S+/gi,
  /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{8,}/g,
  /\b(?:ghp|gho|ghu|ghs|ghr|github_pat|xox[abpr]|glpat|AKIA)[A-Za-z0-9_-]{8,}/g,
  /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9._-]+/g,
  /\b[A-Fa-f0-9]{32,}\b/g,
  /\b[A-Za-z0-9+/_-]{40,}={0,2}/g,
];

/** Hide anything that looks like a credential and flatten whitespace. */
export function redactSecrets(text: string): string {
  const masked = SECRET_PATTERNS.reduce(
    (acc, re) =>
      acc.replace(re, (_m: string, name?: string, sep?: string) =>
        typeof name === 'string' && typeof sep === 'string' ? `${name}${sep}${MASK}` : MASK,
      ),
    text,
  );
  return masked.replace(/\s+/g, ' ').trim();
}

const cap = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

export const waitKey = (a: Agent): string => `${a.id}:${a.waitingSince ?? ''}`;

/** Notification text for one waiting agent. Privacy mode never shows the question. */
export function noticeFor(a: Agent, privacy: boolean): Notice {
  const question = privacy ? '' : redactSecrets(a.question ?? '');
  const body = question
    ? `${a.name} needs you: ${question}`
    : `${a.name} needs you at the boss queue`;
  return { tag: waitKey(a), title: 'Claude Room', body: cap(body, MAX_BODY) };
}

/**
 * Decide which notifications to send now. One per wait, only after WAIT_NOTIFY_MS, only while
 * the tab is hidden. A wait already past the threshold while the tab is visible counts as seen.
 */
export function planNotices(
  state: RoomState,
  now: number,
  ctx: NotifyContext,
  seen: ReadonlySet<string>,
): NoticePlan {
  const waiting = state.bossQueue
    .map((id) => state.agents[id])
    .filter((a): a is Agent => a !== undefined && a.waitingSince !== null);
  const live = new Set(waiting.map(waitKey));
  const kept = [...seen].filter((k) => live.has(k));
  const due = waiting.filter(
    (a) => now - (a.waitingSince ?? now) >= WAIT_NOTIFY_MS && !seen.has(waitKey(a)),
  );
  const canSend = ctx.enabled && ctx.permission === 'granted' && ctx.hidden;
  // While visible the person is looking at the queue already: mark due waits as seen silently.
  const consumed = canSend || !ctx.hidden ? due.map(waitKey) : [];
  return {
    notices: canSend ? due.map((a) => noticeFor(a, ctx.privacy)) : [],
    seen: new Set([...kept, ...consumed]),
  };
}

export type BellAction = 'on' | 'off' | 'ask' | 'blocked';

/** What clicking the bell should do. Permission is requested only when turning it on. */
export function bellDecision(wantOn: boolean, permission: PermissionState): BellAction {
  if (!wantOn) return 'off';
  if (permission === 'granted') return 'on';
  if (permission === 'default') return 'ask';
  return 'blocked';
}

/** Privacy mode: `?privacy` in the URL, or the stored setting ("1" from the Privacy toggle, or "on"). */
export function isPrivacyMode(search: string, stored: string | null): boolean {
  const flag = new URLSearchParams(search).get('privacy');
  if (flag !== null) return flag !== '0' && flag !== 'off' && flag !== 'false';
  return stored === 'on' || stored === '1';
}

export interface Dot {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly border: number;
}

/** Badge dot geometry for a square favicon of the given size (top right corner). */
export function badgeDot(size: number): Dot {
  const r = Math.round(size * 0.22);
  const border = Math.max(1, Math.round(size / 16));
  const edge = r + border;
  return { cx: size - edge, cy: edge, r, border };
}
