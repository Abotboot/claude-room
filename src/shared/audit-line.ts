/**
 * One line of the approvals audit log. No zod and no Node APIs: the permission hook bundles
 * this too, to log a fallback when the server is down.
 */
import type { Decision } from './hook-output';
import { redactSecrets } from './redact';

/** How a request ended: a click, or one of the ways Claude falls back to the terminal. */
export type AuditOutcome = Decision | 'timeout' | 'cancel' | 'fallback' | 'late';

export interface AuditRecord {
  readonly at: number;
  /** Absent when the request never got an id (e.g. the server was down or busy). */
  readonly id?: string;
  readonly outcome: AuditOutcome;
  /** Why it ended without a click (hook-gone, agent-moved-on, busy, server-down...). */
  readonly reason?: string;
  readonly agentId: string;
  readonly tool: string;
  readonly detail: string;
  readonly truncated: boolean;
  /** sha256 and length of the exact tool input JSON (the summary is short and masked). */
  readonly inputSha256?: string;
  readonly inputLength?: number;
}

/** Long enough to recognise the request, short enough that the log never holds whole files. */
export const AUDIT_SUMMARY_MAX = 160;

/** The request in one short line with secrets masked (the log is not a copy of the input). */
export function auditSummary(detail: string): string {
  const masked = redactSecrets(detail);
  return masked.length > AUDIT_SUMMARY_MAX ? `${masked.slice(0, AUDIT_SUMMARY_MAX)}…` : masked;
}

/** One JSON line per outcome for the audit log in CLAUDE_ROOM_HOME. */
export function auditLine(r: AuditRecord): string {
  return `${JSON.stringify({
    time: new Date(r.at).toISOString(),
    ...(r.id ? { id: r.id } : {}),
    outcome: r.outcome,
    ...(r.reason ? { reason: r.reason } : {}),
    agent: r.agentId,
    tool: r.tool,
    summary: auditSummary(r.detail),
    truncated: r.truncated,
    ...(r.inputSha256 ? { input_sha256: r.inputSha256, input_length: r.inputLength } : {}),
    via: 'screen',
  })}\n`;
}
