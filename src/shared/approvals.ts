/**
 * Approve from the screen (opt-in). Pure helpers shared by the server, the permission hook
 * and the web page. Nothing here ever decides on its own: a decision only comes from a click.
 */
import { z } from 'zod';
import { previewOf } from './approval-detail';
import type { Decision } from './hook-output';

export {
  approvalDetail,
  MAX_DETAIL,
  PREVIEW_MAX,
  sanitizeDetail,
  type ApprovalDetail,
} from './approval-detail';
export { APPROVAL_WAIT_MS, hookDecisionOutput } from './hook-output';
export type { Decision, HookDecisionOutput } from './hook-output';

export interface PendingApproval {
  readonly id: string;
  readonly agentId: string;
  readonly tool: string;
  /** The full command, or every field of the tool input, with hidden characters made visible. */
  readonly detail: string;
  /** The input was too long to show in full: it can only be denied here. */
  readonly truncated: boolean;
  readonly createdAt: number;
}

/** Body of POST /api/decision. Strict: anything unexpected is rejected. */
export const DecisionSchema = z
  .object({
    id: z.string().regex(/^[a-f0-9]{32}$/),
    decision: z.enum(['allow', 'deny']),
  })
  .strict();

export interface AuditRecord {
  readonly at: number;
  readonly id: string;
  readonly decision: Decision;
  readonly agentId: string;
  readonly tool: string;
  readonly detail: string;
  readonly truncated: boolean;
}

/** One JSON line per decision for the audit log in CLAUDE_ROOM_HOME. */
export function auditLine(r: AuditRecord): string {
  return `${JSON.stringify({
    time: new Date(r.at).toISOString(),
    id: r.id,
    decision: r.decision,
    agent: r.agentId,
    tool: r.tool,
    detail: r.detail,
    truncated: r.truncated,
    via: 'screen',
  })}\n`;
}

export function approvalFor(
  list: readonly PendingApproval[],
  agentId: string,
): PendingApproval | null {
  return list.find((a) => a.agentId === agentId) ?? null;
}

export function approvalsForAgent(
  list: readonly PendingApproval[],
  agentId: string,
): PendingApproval[] {
  return list.filter((a) => a.agentId === agentId);
}

export interface BubbleApproval {
  readonly id: string;
  readonly preview: string;
}

/**
 * Allow / Deny in a speech bubble only for the approval the queue card shows in full right now,
 * never for one the boss cannot read, and never for truncated input.
 */
export function bubbleApproval(
  list: readonly PendingApproval[],
  agentId: string,
  cardApprovalId: string | null,
): BubbleApproval | null {
  const item = list.find((a) => a.id === cardApprovalId && a.agentId === agentId);
  if (!item || item.truncated || !item.detail) return null;
  return { id: item.id, preview: previewOf(item.tool, item.detail) };
}
