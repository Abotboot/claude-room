/**
 * Routes for approving from the screen (opt-in via the permission hook):
 *   POST /permission    the hook long-polls here until a click, timeout or cancel
 *   GET  /api/bootstrap the page fetches the per-launch token (same origin only)
 *   POST /api/decision  the page sends Allow/Deny with the token (same origin only)
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  approvalDetail,
  auditLine,
  DecisionSchema,
  type PendingApproval,
} from '../shared/approvals';
import { HookPayloadSchema, toRoomEvent, type RoomEvent } from '../shared/events';
import type { ApprovalBroker } from './approvals';
import { appendAudit } from './audit';
import { isBootstrapAllowed, isSameOrigin, isSameOriginFetch, tokenMatches } from './guards';
import { BodyTooLarge, parseJsonBody, send } from './http';
import { agentKey } from '../shared/reducer';

const DECISION_BODY_LIMIT = 1_024;

export interface ApproveContext {
  readonly broker: ApprovalBroker;
  readonly token: string;
  readonly auditFile: string | null;
  readonly bodyLimit: number;
  now(): number;
  /** Apply the PermissionRequest to the room; returns true if the agent is waiting for the boss. */
  onAsk(event: RoomEvent): boolean;
  onDecided(item: PendingApproval, decision: 'allow' | 'deny'): void;
}

export async function handlePermission(
  ctx: ApproveContext,
  req: IncomingMessage,
  res: ServerResponse,
) {
  // The hook is a plain Node process; browsers always send an Origin on POST.
  if (req.headers.origin !== undefined) return send(res, 403, { error: 'forbidden origin' });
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
  if (!ctx.onAsk(event)) return send(res, 204);
  const tool = parsed.data.tool_name ?? 'unknown';
  const request = ctx.broker.open({
    agentId: agentKey(event),
    tool,
    ...approvalDetail(tool, parsed.data.tool_input),
  });
  if (!request) return send(res, 204);
  res.on('close', () => request.cancel());
  const decision = await request.wait;
  if (decision) send(res, 200, { decision });
  else send(res, 204);
}

export function handleBootstrap(ctx: ApproveContext, req: IncomingMessage, res: ServerResponse) {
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
  if (!tokenMatches(ctx.token, req.headers['x-claude-room-token'])) {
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
  const { id, decision } = parsed.data;
  const item = ctx.broker.list().find((a) => a.id === id);
  if (!item) return send(res, 404, { error: 'not pending' });
  // The boss could not see all of it: only Deny here, Allow must happen in the terminal.
  if (item.truncated && decision === 'allow') {
    return send(res, 409, { error: 'too long to review here, answer in the terminal' });
  }
  if (ctx.auditFile) {
    try {
      appendAudit(ctx.auditFile, auditLine({ ...item, at: ctx.now(), decision }));
    } catch {
      // Fail closed: no decision without an audit line. Claude falls back to the terminal.
      return send(res, 500, { error: 'could not write the audit log' });
    }
  }
  if (!ctx.broker.decide(id, decision)) return send(res, 404, { error: 'not pending' });
  ctx.onDecided(item, decision);
  send(res, 204);
}
