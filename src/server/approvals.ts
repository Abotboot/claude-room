/**
 * Holds permission requests from the opt-in hook until the boss clicks Allow or Deny.
 * Every request ends exactly once: with a click, a timeout, a cancel or shutdown.
 * Null means "no answer": the hook prints nothing and Claude asks in the terminal.
 */
import { randomBytes } from 'node:crypto';
import type { Decision, PendingApproval } from '../shared/approvals';
import type { RoomEvent } from '../shared/events';
import { tokenMatches } from './guards';

/** Plenty for real use, small enough that a flood can't grow memory. */
export const MAX_PENDING = 32;

/** Why a request ended without a click (written to the audit log). */
export type CancelReason = 'hook-gone' | 'agent-moved-on' | 'answered-in-terminal' | 'shutdown';

export interface ApprovalRequest {
  readonly id: string;
  readonly nonce: string;
  readonly wait: Promise<Decision | null>;
  cancel(): void;
}

/** How a request ended without a click, as remembered for a late click. */
export type Ending = 'timeout' | 'cancel' | Decision;

export type FindResult =
  | { readonly ok: true; readonly item: PendingApproval; readonly alive: boolean }
  | {
      readonly ok: false;
      readonly why: 'ended';
      readonly item: PendingApproval;
      readonly ending: Ending;
    }
  | { readonly ok: false; readonly why: 'not-pending' | 'bad-nonce' };

/** Audit-only facts about a request, never sent to the page. */
export interface AuditExtras {
  readonly inputSha256?: string;
  readonly inputLength?: number;
}

export interface OpenExtra {
  /** Identifies the tool call, so a finished tool ends only its own request. */
  readonly matchKey?: string | null;
  /** The PermissionRequest event, to keep the agent asking while this request waits. */
  readonly ask?: RoomEvent | null;
  /** False once the hook's connection is gone (a click then comes too late). */
  readonly alive?: () => boolean;
  readonly audit?: AuditExtras;
}

export interface ApprovalBroker {
  open(
    item: Pick<PendingApproval, 'agentId' | 'tool' | 'detail' | 'truncated'>,
    extra?: OpenExtra,
  ): ApprovalRequest | null;
  /**
   * The pending request with this id, only if the nonce is its own (constant-time compare).
   * A request that ended a moment ago is reported as 'ended' (only with its own nonce).
   */
  find(id: string, nonce: string): FindResult;
  /** Ends a request whose outcome the caller already logged (a late click). */
  cancelQuietly(id: string): void;
  /** Audit-only facts of a pending request. */
  auditOf(id: string): AuditExtras;
  /** Returns the request if it was pending (and ends it), else null. Single use. */
  decide(id: string, decision: Decision): PendingApproval | null;
  /** Ends the oldest request of this agent for this tool call; null if none matches. */
  cancelMatching(agentId: string, matchKey: string): PendingApproval | null;
  /** Ends requests for agents that are no longer waiting for the boss. */
  keepOnly(waitingAgentIds: ReadonlySet<string>): void;
  /** The ask event of the oldest request this agent still waits on, if any. */
  askFor(agentId: string): RoomEvent | null;
  list(): PendingApproval[];
  closeAll(): void;
}

interface Entry {
  readonly item: PendingApproval;
  readonly matchKey: string | null;
  readonly ask: RoomEvent | null;
  readonly alive: () => boolean;
  readonly audit: AuditExtras;
  readonly finish: (d: Decision | null) => void;
}

type How =
  | { readonly kind: 'decision'; readonly decision: Decision }
  | { readonly kind: 'timeout' }
  | { readonly kind: 'cancel'; readonly reason: CancelReason; readonly quiet?: boolean };

/** How many ended requests are remembered for late clicks. */
const RECENT = 64;

const hex16 = () => randomBytes(16).toString('hex');

export function createApprovalBroker(opts: {
  timeoutMs: number;
  now: () => number;
  onChange: () => void;
  /** Told about every end without a click (timeout or cancel), for the audit log. */
  onEnd?: (
    item: PendingApproval,
    outcome: 'timeout' | 'cancel',
    reason: CancelReason | undefined,
    audit: AuditExtras,
  ) => void;
}): ApprovalBroker {
  let pending: ReadonlyMap<string, Entry> = new Map();
  let recent: ReadonlyArray<{ readonly item: PendingApproval; readonly ending: Ending }> = [];

  const end = (id: string, how: How): Entry | null => {
    const entry = pending.get(id);
    if (!entry) return null;
    pending = new Map([...pending].filter(([k]) => k !== id));
    const ending: Ending = how.kind === 'decision' ? how.decision : how.kind;
    recent = [...recent.slice(-(RECENT - 1)), { item: entry.item, ending }];
    entry.finish(how.kind === 'decision' ? how.decision : null);
    if (how.kind === 'timeout') opts.onEnd?.(entry.item, 'timeout', undefined, entry.audit);
    if (how.kind === 'cancel' && !how.quiet) {
      opts.onEnd?.(entry.item, 'cancel', how.reason, entry.audit);
    }
    opts.onChange();
    return entry;
  };
  const cancel = (id: string, reason: CancelReason) => end(id, { kind: 'cancel', reason });
  const entries = () => [...pending.values()];

  return {
    open(input, extra = {}) {
      if (pending.size >= MAX_PENDING) return null;
      const id = hex16();
      const nonce = hex16();
      const item: PendingApproval = { ...input, id, nonce, createdAt: opts.now() };
      // The timer fires later, after the executor below has registered the entry.
      const timer = setTimeout(() => end(id, { kind: 'timeout' }), opts.timeoutMs);
      timer.unref?.();
      const wait = new Promise<Decision | null>((resolve) => {
        const finish = (d: Decision | null) => {
          clearTimeout(timer);
          resolve(d);
        };
        const entry: Entry = {
          item,
          matchKey: extra.matchKey ?? null,
          ask: extra.ask ?? null,
          alive: extra.alive ?? (() => true),
          audit: extra.audit ?? {},
          finish,
        };
        pending = new Map([...pending, [id, entry]]);
      });
      opts.onChange();
      return { id, nonce, wait, cancel: () => void cancel(id, 'hook-gone') };
    },
    find(id, nonce) {
      const entry = pending.get(id);
      if (entry) {
        if (!tokenMatches(entry.item.nonce, nonce)) return { ok: false, why: 'bad-nonce' };
        return { ok: true, item: entry.item, alive: entry.alive() };
      }
      const ended = recent.find((r) => r.item.id === id);
      if (ended && tokenMatches(ended.item.nonce, nonce)) {
        return { ok: false, why: 'ended', item: ended.item, ending: ended.ending };
      }
      return { ok: false, why: 'not-pending' };
    },
    auditOf: (id) => pending.get(id)?.audit ?? {},
    cancelQuietly: (id) => void end(id, { kind: 'cancel', reason: 'hook-gone', quiet: true }),
    decide: (id, decision) => end(id, { kind: 'decision', decision })?.item ?? null,
    cancelMatching(agentId, matchKey) {
      const hit = entries().find((e) => e.item.agentId === agentId && e.matchKey === matchKey);
      return hit ? (cancel(hit.item.id, 'answered-in-terminal')?.item ?? null) : null;
    },
    keepOnly(waiting) {
      for (const e of entries()) {
        if (!waiting.has(e.item.agentId)) cancel(e.item.id, 'agent-moved-on');
      }
    },
    askFor: (agentId) => entries().find((e) => e.item.agentId === agentId && e.ask)?.ask ?? null,
    list: () => entries().map((e) => e.item),
    closeAll() {
      for (const id of [...pending.keys()]) cancel(id, 'shutdown');
    },
  };
}
