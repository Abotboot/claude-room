/**
 * Routes for sending a message to an agent (opt-in via the message hook):
 *   POST /inbox                the hook long-polls here after every turn; it proves it knows the
 *                              per-launch secret, and the message it gets back is signed
 *   POST /api/message          the page sends a message (same-origin fetch, page token)
 *   POST /api/message/cancel   the page withdraws a message that is still waiting
 * This computer only, never phones. Every sent, delivered and withdrawn message is logged.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { cleanMessage, MESSAGE_MAX, type InboxItem } from '../shared/inbox';
import { redactSecrets } from '../shared/redact';
import { hookChallenge } from './approve-routes';
import { isSameOrigin, isSameOriginFetch, tokenMatches } from './guards';
import { bodyDigest, inboxProof, type ChallengeGuard } from './hook-auth';
import { BodyTooLarge, isJson, parseJsonBody, readBody, send } from './http';
import { newMessageId, type Inbox } from './inbox';
import type { RateLimiter, RateRule } from './rate-limit';

/** Claude Code session ids: letters, digits, dashes and underscores. */
export const SESSION_ID = /^[A-Za-z0-9_-]{1,100}$/;
const POLL_BODY_LIMIT = 1_024;
/** Room for the longest message, JSON-escaped. */
const MESSAGE_BODY_LIMIT = MESSAGE_MAX * 8;

export type InboxRoute = 'inbox' | 'message';

/** A hook polls about once a minute per idle session; a person sends a few messages a minute. */
export const DEFAULT_INBOX_LIMITS: Readonly<Record<InboxRoute, RateRule>> = {
  inbox: { limit: 240, windowMs: 60_000 },
  message: { limit: 20, windowMs: 60_000 },
};

/** One line of messages.log. The text is masked and short: the log is not a transcript. */
export interface MessageRecord {
  readonly outcome: 'sent' | 'delivered' | 'cancelled';
  readonly session: string;
  readonly id: string;
  readonly text: string;
}

export const LOG_TEXT_MAX = 300;

export function messageLine(r: MessageRecord, at: number): string {
  const masked = redactSecrets(r.text);
  return `${JSON.stringify({
    time: new Date(at).toISOString(),
    id: r.id,
    outcome: r.outcome,
    session: r.session,
    text: masked.length > LOG_TEXT_MAX ? `${masked.slice(0, LOG_TEXT_MAX)}…` : masked,
    length: r.text.length,
    via: 'screen',
  })}\n`;
}

export interface InboxContext {
  readonly inbox: Inbox;
  /** Page token, the same one approve from the screen hands out. */
  readonly token: string;
  readonly hookSecret: string | null;
  readonly challenges: ChallengeGuard;
  readonly limiter: RateLimiter;
  /** True when the session belongs to a main agent the room knows and has not ended. */
  knows(session: string): boolean;
  /** Appends one log line. Throws if it cannot write (sending then fails closed). */
  log(record: MessageRecord): void;
}

const PollSchema = z.object({
  session_id: z.string().regex(SESSION_ID),
  started: z.number().int().nonnegative(),
});
const SendSchema = z.object({
  session: z.string().regex(SESSION_ID),
  text: z.string().max(MESSAGE_MAX * 2),
});
const CancelSchema = z.object({
  session: z.string().regex(SESSION_ID),
  id: z.string().regex(/^[a-f0-9]{24}$/),
});

function withinLimit(ctx: InboxContext, route: InboxRoute, res: ServerResponse): boolean {
  const r = ctx.limiter.take(route);
  if (r.ok) return true;
  const retry = String(Math.max(1, Math.ceil(r.retryAfterMs / 1000)));
  send(res, 429, { error: 'too many requests' }, { 'retry-after': retry });
  return false;
}

/** The hook's long poll: a signed message (200), nothing yet (204), or stop listening (410). */
export async function handleInboxPoll(
  ctx: InboxContext,
  req: IncomingMessage,
  res: ServerResponse,
) {
  const refuse = (status: number, error: string) => {
    req.resume();
    send(res, status, { error });
  };
  if (req.headers.origin !== undefined) return refuse(403, 'forbidden origin');
  if (!isJson(req)) return refuse(415, 'expected application/json');
  if (!ctx.hookSecret) return refuse(403, 'not the claude-room hook');
  let text: string;
  try {
    text = await readBody(req, POLL_BODY_LIMIT);
  } catch (err) {
    return send(res, err instanceof BodyTooLarge ? 413 : 400, { error: 'invalid body' });
  }
  const challenge = hookChallenge(ctx, req, bodyDigest(text));
  if (!challenge) return send(res, 403, { error: 'not the claude-room hook' });
  if (!withinLimit(ctx, 'inbox', res)) return;
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    return send(res, 400, { error: 'invalid body' });
  }
  const parsed = PollSchema.safeParse(raw);
  if (!parsed.success) return send(res, 400, { error: 'invalid poll' });
  const { session_id: session, started } = parsed.data;
  const listener = ctx.inbox.listen(session, started, () => !res.destroyed);
  res.on('close', () => listener.stop());
  const answer = await listener.wait;
  if (answer.kind === 'nothing') return send(res, 204);
  if (answer.kind === 'gone') return send(res, 410, { error: 'stop listening' });
  const { id, text: message } = answer.item;
  const proof = inboxProof(ctx.hookSecret, challenge, id, session, bodyDigest(message));
  send(res, 200, { id, text: message, proof }, { 'cache-control': 'no-store' });
}

/** Same checks as an approval click: exact origin, same-origin fetch, JSON, page token. */
function pageAllowed(ctx: InboxContext, req: IncomingMessage, res: ServerResponse): boolean {
  const refuse = (status: number, error: string) => {
    req.resume();
    send(res, status, { error });
    return false;
  };
  const { origin, host } = req.headers;
  if (!isSameOrigin(origin, host) || !isSameOriginFetch(req.headers)) {
    return refuse(403, 'forbidden origin');
  }
  if (!isJson(req)) return refuse(415, 'expected application/json');
  if (!tokenMatches(ctx.token, req.headers['x-claude-room-token'])) {
    return refuse(403, 'bad token');
  }
  if (!ctx.hookSecret) return refuse(503, 'messages are off');
  if (!withinLimit(ctx, 'message', res)) {
    req.resume();
    return false;
  }
  return true;
}

async function bodyOf<T>(
  req: IncomingMessage,
  res: ServerResponse,
  schema: z.ZodType<T>,
): Promise<T | null> {
  let raw: unknown;
  try {
    raw = await parseJsonBody(req, MESSAGE_BODY_LIMIT);
  } catch {
    send(res, 400, { error: 'invalid body' });
    return null;
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    send(res, 400, { error: 'invalid message' });
    return null;
  }
  return parsed.data;
}

/** Logs first: no message goes out without a log line (fail closed). */
function logged(ctx: InboxContext, res: ServerResponse, record: MessageRecord): boolean {
  try {
    ctx.log(record);
    return true;
  } catch {
    send(res, 500, { error: 'could not write the message log' });
    return false;
  }
}

export async function handleMessage(ctx: InboxContext, req: IncomingMessage, res: ServerResponse) {
  if (!pageAllowed(ctx, req, res)) return;
  const body = await bodyOf(req, res, SendSchema);
  if (!body) return;
  const text = cleanMessage(body.text);
  if (!text) return send(res, 400, { error: 'empty, too long or has control characters' });
  if (!ctx.knows(body.session)) return send(res, 404, { error: 'no such agent' });
  if (ctx.inbox.view(body.session).items.some((i) => i.status === 'waiting')) {
    return send(res, 409, { error: 'a message is already waiting' });
  }
  const id = newMessageId();
  if (!logged(ctx, res, { outcome: 'sent', session: body.session, id, text })) return;
  const sent = ctx.inbox.send(body.session, text, id);
  if (!sent.ok) return send(res, 409, { error: 'a message is already waiting' });
  send(res, 201, publicItem(sent.item));
}

export async function handleMessageCancel(
  ctx: InboxContext,
  req: IncomingMessage,
  res: ServerResponse,
) {
  if (!pageAllowed(ctx, req, res)) return;
  const body = await bodyOf(req, res, CancelSchema);
  if (!body) return;
  if (!ctx.inbox.cancel(body.session, body.id)) return send(res, 404, { error: 'not waiting' });
  send(res, 204);
}

export const publicItem = (i: InboxItem) => ({ id: i.id, at: i.at, status: i.status });
