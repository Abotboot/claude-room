/**
 * Approve from the screen (opt-in). Pure helpers shared by the server, the permission hook
 * and the web page. Nothing here ever decides on its own: a decision only comes from a click.
 */
import { z } from 'zod';
import { previewOf } from './approval-detail';

export {
  approvalDetail,
  MAX_DETAIL,
  PREVIEW_MAX,
  sanitizeDetail,
  sanitizeTool,
  type ApprovalDetail,
} from './approval-detail';
export {
  AUDIT_SUMMARY_MAX,
  auditLine,
  auditSummary,
  type AuditOutcome,
  type AuditRecord,
} from './audit-line';
export { APPROVAL_WAIT_MS, hookDecisionOutput } from './hook-output';
export type { Decision, HookDecisionOutput } from './hook-output';

export interface PendingApproval {
  readonly id: string;
  /**
   * Random per request, sent back with the decision: an answer only applies to the exact
   * request it names, and only once.
   */
  readonly nonce: string;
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
    nonce: z.string().regex(/^[a-f0-9]{32}$/),
    decision: z.enum(['allow', 'deny']),
  })
  .strict();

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
