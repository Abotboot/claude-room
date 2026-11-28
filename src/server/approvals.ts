/**
 * Holds permission requests from the opt-in hook until the boss clicks Allow or Deny.
 * Every request ends exactly once: with a click, a timeout, a cancel or shutdown.
 * Null means "no answer": the hook prints nothing and Claude asks in the terminal.
 */
import { randomBytes } from 'node:crypto';
import type { Decision, PendingApproval } from '../shared/approvals';

/** Plenty for real use, small enough that a flood can't grow memory. */
export const MAX_PENDING = 32;

export interface ApprovalRequest {
  readonly id: string;
  readonly wait: Promise<Decision | null>;
  cancel(): void;
}

export interface ApprovalBroker {
  open(
    item: Pick<PendingApproval, 'agentId' | 'tool' | 'detail' | 'truncated'>,
  ): ApprovalRequest | null;
  /** Returns the request if it was pending (and ends it), else null. Single use. */
  decide(id: string, decision: Decision): PendingApproval | null;
  /** Ends requests for agents that are no longer waiting for the boss. */
  keepOnly(waitingAgentIds: ReadonlySet<string>): void;
  list(): PendingApproval[];
  closeAll(): void;
}

interface Entry {
  readonly item: PendingApproval;
  readonly finish: (d: Decision | null) => void;
}

export function createApprovalBroker(opts: {
  timeoutMs: number;
  now: () => number;
  onChange: () => void;
}): ApprovalBroker {
  let pending: ReadonlyMap<string, Entry> = new Map();

  const end = (id: string, decision: Decision | null): Entry | null => {
    const entry = pending.get(id);
    if (!entry) return null;
    pending = new Map([...pending].filter(([k]) => k !== id));
    entry.finish(decision);
    opts.onChange();
    return entry;
  };

  return {
    open(input) {
      if (pending.size >= MAX_PENDING) return null;
      const id = randomBytes(16).toString('hex');
      const item: PendingApproval = { ...input, id, createdAt: opts.now() };
      // The timer fires later, after the executor below has registered the entry.
      const timer = setTimeout(() => end(id, null), opts.timeoutMs);
      timer.unref?.();
      const wait = new Promise<Decision | null>((resolve) => {
        const finish = (d: Decision | null) => {
          clearTimeout(timer);
          resolve(d);
        };
        pending = new Map([...pending, [id, { item, finish }]]);
      });
      opts.onChange();
      return { id, wait, cancel: () => void end(id, null) };
    },
    decide: (id, decision) => end(id, decision)?.item ?? null,
    keepOnly(waiting) {
      for (const [id, e] of pending) if (!waiting.has(e.item.agentId)) end(id, null);
    },
    list: () => [...pending.values()].map((e) => e.item),
    closeAll() {
      for (const id of [...pending.keys()]) end(id, null);
    },
  };
}
