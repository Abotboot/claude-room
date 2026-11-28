/**
 * Routes for approving from the screen (opt-in via the permission hook):
 *   POST /permission    the hook long-polls here until a click, timeout or cancel
 *   GET  /api/bootstrap the page fetches the per-launch token (same origin only)
 *   POST /api/decision  the page sends Allow/Deny with the token and the request's nonce
 * All three are rate limited. The server only routes them for this computer, never phones.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  approvalDetail,
  DecisionSchema,
  type AuditRecord,
  type PendingApproval,
} from '../shared/approvals';
import { HookPayloadSchema, toRoomEvent, type RoomEvent } from '../shared/events';
import { agentKey } from '../shared/reducer';
import type { ApprovalBroker } from './approvals';
import { isBootstrapAllowed, isSameOrigin, isSameOriginFetch, tokenMatches } from './guards';
import { BodyTooLarge, parseJsonBody, send } from './http';
import type { RateLimiter, RateRule } from './rate-limit';
import { toolCallKey } from './tool-key';

const DECISION_BODY_LIMIT = 1_024;

export type ApproveRoute = 'permission' | 'decision' | 'bootstrap';

/**
 * Real use is human-paced: a handful of permission prompts and clicks a minute, one bootstrap
 * per page load. A flood gets 429; the hook then prints nothing and Claude asks in the terminal.
 */
export const DEFAULT_APPROVE_LIMITS: Readonly<Record<ApproveRoute, RateRule>> = {
  permission: { limit: 60, windowMs: 60_000 },
  decision: { limit: 30, windowMs: 10_000 },
  bootstrap: { limit: 30, windowMs: 60_000 },
};

export type AuditInput = Omit<AuditRecord, 'at'>;

export interface ApproveContext {
  readonly broker: ApprovalBroker;
  readonly token: string;
  readonly limiter: RateLimiter;
  readonly bodyLimit: number;
  /** Appends one audit line. Throws if it cannot write (decisions then fail closed). */
  audit(record: AuditInput): void;
  /** Best effort: outcomes that change nothing (fallbacks) must never break the hook. */
  auditQuietly(record: AuditInput): void;
  now(): number;
  /** Apply the PermissionRequest to the room; returns true if the agent is waiting for the boss. */
  onAsk(event: RoomEvent): boolean;
  onDecided(item: PendingApproval, decision: 'allow' | 'deny'): void;
}

/** Answers 429 and returns false when the route is over its limit. */
function withinLimit(ctx: ApproveContext, route: ApproveRoute, res: ServerResponse): boolean {
  const r = ctx.limiter.take(route);
  if (r.ok) return true;
  const retry = String(Math.max(1, Math.ceil(r.retryAfterMs / 1000)));
  send(res, 429, { error: 'too many requests' }, { 'retry-after': retry });
  return false;
}

export async function handlePermission(
  ctx: ApproveContext,
  req: IncomingMessage,
  res: ServerResponse,
) {
  // The hook is a plain Node process; browsers always send an Origin on POST.
  if (req.headers.origin !== undefined) return send(res, 403, { error: 'forbidden origin' });
  if (!withinLimit(ctx, 'permission', res)) return void req.resume();
  let raw: unknown;
  try {
    raw = await parseJsonBody(req, ctx.bodyLimit);
  } catch (err) {
    return send(res, err instanceof BodyTooLarge ? 413 : 400, { error: 'invalid body' });
  }
  const parsed = HookPayloadSchema.safeParse(raw);
  const event = toRoomEvent(raw, ctx.now());
  if (!parsed.success || !event || parsed.data.hook_event_name !== 'PermissionRequest') {
    return send(res, 400, { error: 'not a PermissionRequest hook payload' });
  }
  const tool = parsed.data.tool_name ?? 'unknown';
  const shown = approvalDetail(tool, parsed.data.tool_input);
  const agentId = agentKey(event);
  const fallback = (reason: string) => {
    ctx.auditQuietly({ outcome: 'fallback', reason, agentId, tool, ...shown });
    send(res, 204);
  };
  if (!ctx.onAsk(event)) return fallback('not-waiting');
  const request = ctx.broker.open(
    { agentId, tool, ...shown },
    { matchKey: toolCallKey(raw), ask: event },
  );
  if (!request) return fallback('busy');
  res.on('close', () => request.cancel());
  const decision = await request.wait;
  if (decision) send(res, 200, { decision });
  else send(res, 204);
}

export function handleBootstrap(ctx: ApproveContext, req: IncomingMessage, res: ServerResponse) {
  if (!withinLimit(ctx, 'bootstrap', res)) return;
  if (!isBootstrapAllowed(req.headers)) return send(res, 403, { error: 'forbidden' });
  send(res, 200, { token: ctx.token }, { 'cache-control': 'no-store' });
}

export async function handleDecision(
  ctx: ApproveContext,
  req: IncomingMessage,
  res: ServerResponse,
) {
  const { origin, host } = req.headers;
  if (!isSameOrigin(origin, host) || !isSameOriginFetch(req.headers)) {
    return send(res, 403, { error: 'forbidden origin' });
  }
  if (!withinLimit(ctx, 'decision', res)) return void req.resume();
  // A JSON body and a custom header make any cross-site attempt need a CORS preflight.
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) {
    req.resume();
    return send(res, 415, { error: 'expected application/json' });
  }
  if (!tokenMatches(ctx.token, req.headers['x-claude-room-token'])) {
    req.resume();
    return send(res, 403, { error: 'bad token' });
  }
  let raw: unknown;
  try {
    raw = await parseJsonBody(req, DECISION_BODY_LIMIT);
  } catch {
    return send(res, 400, { error: 'invalid body' });
  }
  const parsed = DecisionSchema.safeParse(raw);
  if (!parsed.success) return send(res, 400, { error: 'invalid decision' });
  const { id, nonce, decision } = parsed.data;
  const found = ctx.broker.find(id, nonce);
  if (!found.ok && found.why === 'not-pending') return send(res, 404, { error: 'not pending' });
  if (!found.ok) return send(res, 403, { error: 'bad nonce' });
  const { item } = found;
  // The boss could not see all of it: only Deny here, Allow must happen in the terminal.
  if (item.truncated && decision === 'allow') {
    return send(res, 409, { error: 'too long to review here, answer in the terminal' });
  }
  try {
    ctx.audit({ ...item, outcome: decision });
  } catch {
    // Fail closed: no decision without an audit line. Claude falls back to the terminal.
    return send(res, 500, { error: 'could not write the audit log' });
  }
  // find, audit and decide run without an await in between, so nothing can slip in.
  if (!ctx.broker.decide(id, decision)) return send(res, 404, { error: 'not pending' });
  ctx.onDecided(item, decision);
  send(res, 204);
}
