/**
 * Approve from the screen (opt-in). Pure helpers shared by the server, the permission hook
 * and the web page. Nothing here ever decides on its own: a decision only comes from a click.
 */
import { z } from 'zod';
import type { Decision } from './hook-output';

/** Longest command / path we keep for showing and auditing. */
export const MAX_DETAIL = 4_000;
export { APPROVAL_WAIT_MS, hookDecisionOutput } from './hook-output';
export type { Decision, HookDecisionOutput } from './hook-output';

export interface PendingApproval {
  readonly id: string;
  readonly agentId: string;
  readonly tool: string;
  /** The full command, file path or URL the agent wants to use. */
  readonly detail: string;
  readonly createdAt: number;
}

/** Body of POST /api/decision. Strict: anything unexpected is rejected. */
export const DecisionSchema = z
  .object({
    id: z.string().regex(/^[a-f0-9]{32}$/),
    decision: z.enum(['allow', 'deny']),
  })
  .strict();

const DETAIL_KEYS = ['command', 'file_path', 'notebook_path', 'url', 'query', 'pattern'] as const;

const cap = (text: string) => (text.length > MAX_DETAIL ? `${text.slice(0, MAX_DETAIL)}…` : text);

/** What exactly is being approved, shown in full so the boss knows what they click on. */
export function approvalDetail(tool: string, input: unknown): string {
  if (!input || typeof input !== 'object') return tool;
  const record = input as Record<string, unknown>;
  for (const key of DETAIL_KEYS) {
    const value = record[key];
    if (typeof value === 'string' && value) return cap(value);
  }
  try {
    return cap(JSON.stringify(input));
  } catch {
    return tool;
  }
}

export interface AuditRecord {
  readonly at: number;
  readonly id: string;
  readonly decision: Decision;
  readonly agentId: string;
  readonly tool: string;
  readonly detail: string;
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
    via: 'screen',
  })}\n`;
}

export function approvalFor(
  list: readonly PendingApproval[],
  agentId: string,
): PendingApproval | null {
  return list.find((a) => a.agentId === agentId) ?? null;
}
