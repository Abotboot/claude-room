/**
 * Routes for approving from the screen (opt-in via the permission hook):
 *   POST /permission    the hook long-polls here until a click, timeout or cancel; it must
 *                       prove it knows the per-launch server secret, and the answer is signed
 *   GET  /api/bootstrap the page fetches the per-launch token (same-origin fetch, never framed)
 *   POST /api/decision  the page sends Allow/Deny with the token and the request's nonce
 * The server only routes them for this computer, never phones. Rate limits count only callers
 * that passed authentication, so nobody else can lock the boss out of clicking.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  approvalDetail,
  DecisionSchema,
  sanitizeTool,
  type AuditRecord,
  type PendingApproval,
} from '../shared/approvals';
import { HookPayloadSchema, toRoomEvent, type RoomEvent } from '../shared/events';
import { agentKey } from '../shared/reducer';
import type { ApprovalBroker } from './approvals';
import { isBootstrapAllowed, isSameOrigin, isSameOriginFetch, tokenMatches } from './guards';
import {
  CHALLENGE_HEADER,
  hookProof,
  PROOF_HEADER,
  proofMatches,
  serverProof,
  type ChallengeGuard,
} from './hook-auth';
import { BodyTooLarge, isJson, parseJsonBody, send } from './http';
import type { RateLimiter, RateRule } from './rate-limit';
import { inputDigest, toolCallKey } from './tool-key';

const DECISION_BODY_LIMIT = 1_024;

/** Questions to the user, not permissions: always answered in the terminal. */
export const NOT_ROUTED_TOOLS: ReadonlySet<string> = new Set(['AskUserQuestion', 'ExitPlanMode']);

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
  /** Page token, handed out by the bootstrap. */
  readonly token: string;
  /** Shared with the hook via server.json; null turns /permission off. */
  readonly hookSecret: string | null;
  readonly challenges: ChallengeGuard;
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

/** The challenge of an authenticated hook request, or null (refuse it). */
function hookChallenge(ctx: ApproveContext, req: IncomingMessage): string | null {
  const secret = ctx.hookSecret;
  const challenge = req.headers[CHALLENGE_HEADER];
  if (!secret || typeof challenge !== 'string') return null;
  if (!proofMatches(req.headers[PROOF_HEADER], hookProof(secret, challenge))) return null;
  // Checked after the proof, so only the real hook can use up a challenge.
  return ctx.challenges.fresh(challenge) ? challenge : null;
}

export async function handlePermission(
  ctx: ApproveContext,
  req: IncomingMessage,
  res: ServerResponse,
) {
  // The hook is a plain Node process; browsers always send an Origin on POST.
  const refuse = (status: number, error: string) => {
    req.resume();
    send(res, status, { error });
  };
  if (req.headers.origin !== undefined) return refuse(403, 'forbidden origin');
  if (!isJson(req)) return refuse(415, 'expected application/json');
  const challenge = hookChallenge(ctx, req);
  if (!challenge) return refuse(403, 'not the claude-room hook');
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
  const rawTool = parsed.data.tool_name ?? 'unknown';
  const tool = sanitizeTool(rawTool);
  const shown = approvalDetail(rawTool, parsed.data.tool_input);
  const audit = inputDigest(parsed.data.tool_input);
  const agentId = agentKey(event);
  const fallback = (reason: string) => {
    ctx.auditQuietly({ outcome: 'fallback', reason, agentId, tool, ...shown, ...audit });
    send(res, 204);
  };
  if (NOT_ROUTED_TOOLS.has(rawTool)) return fallback('not-a-permission');
  if (!ctx.onAsk(event)) return fallback('not-waiting');
  const request = ctx.broker.open(
    { agentId, tool, ...shown },
    { matchKey: toolCallKey(raw), ask: event, audit, alive: () => !res.destroyed },
  );
  if (!request) return fallback('busy');
  res.on('close', () => request.cancel());
  const decision = await request.wait;
  if (!decision) return send(res, 204);
  const proof = serverProof(ctx.hookSecret ?? '', challenge, decision, request.id);
  send(res, 200, { decision, id: request.id, proof });
}

export function handleBootstrap(ctx: ApproveContext, req: IncomingMessage, res: ServerResponse) {
  if (!isBootstrapAllowed(req.headers)) return send(res, 403, { error: 'forbidden' });
  if (!withinLimit(ctx, 'bootstrap', res)) return;
  send(res, 200, { token: ctx.token }, { 'cache-control': 'no-store' });
}

export async function handleDecision(
  ctx: ApproveContext,
  req: IncomingMessage,
  res: ServerResponse,
) {
  const refuse = (status: number, error: string) => {
    req.resume();
    send(res, status, { error });
  };
  const { origin, host } = req.headers;
  if (!isSameOrigin(origin, host) || !isSameOriginFetch(req.headers)) {
    return refuse(403, 'forbidden origin');
  }
  // A JSON body and a custom header make any cross-site attempt need a CORS preflight.
  if (!isJson(req)) return refuse(415, 'expected application/json');
  if (!tokenMatches(ctx.token, req.headers['x-claude-room-token'])) {
    return refuse(403, 'bad token');
  }
  if (!withinLimit(ctx, 'decision', res)) return void req.resume();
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
  if (!found.ok) {
    if (found.why === 'bad-nonce') return send(res, 403, { error: 'bad nonce' });
    // A second click on a request already answered is a replay, not news: refused, not logged.
    if (found.why === 'ended' && (found.ending === 'timeout' || found.ending === 'cancel')) {
      // The hook already gave up: this click changes nothing, and the log says so.
      const reason = `${decision} after ${found.ending}`;
      ctx.auditQuietly({ ...found.item, outcome: 'late', reason });
    }
    return send(res, 404, { error: 'not pending' });
  }
  const { item } = found;
  // The boss could not see all of it: only Deny here, Allow must happen in the terminal.
  if (item.truncated && decision === 'allow') {
    return send(res, 409, { error: 'too long to review here, answer in the terminal' });
  }
  const extras = ctx.broker.auditOf(id);
  if (!found.alive) {
    // The hook's connection is gone but the close was not seen yet: too late to answer.
    ctx.auditQuietly({
      ...item,
      ...extras,
      outcome: 'late',
      reason: `${decision} after hook-gone`,
    });
    ctx.broker.cancelQuietly(id);
    return send(res, 404, { error: 'not pending' });
  }
  try {
    ctx.audit({ ...item, ...extras, outcome: decision });
  } catch {
    // Fail closed: no decision without an audit line. Claude falls back to the terminal.
    return send(res, 500, { error: 'could not write the audit log' });
  }
  // find, audit and decide run without an await in between, so nothing can slip in.
  if (!ctx.broker.decide(id, decision)) return send(res, 404, { error: 'not pending' });
  ctx.onDecided(item, decision);
  send(res, 204);
}
