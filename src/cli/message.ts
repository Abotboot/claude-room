/**
 * Opt-in message hook ("claude-room install --messages-from-screen"). Claude Code runs it in the
 * background after every turn (Stop, async + asyncRewake). It waits for a message the user sends
 * from the Claude Room page; when one arrives it prints the message to stderr and exits 2, which
 * wakes Claude even when the session is idle.
 *
 * Rules: exit 2 only for a message the real server signed for this session. On anything else
 * (server down, impostor, the user typed in the terminal, time up, any error) exit 0 silently.
 * Trust root: only the server.json next to this installed script, never the environment.
 */
import { request } from 'node:http';
import {
  bodyDigest,
  CHALLENGE_HEADER,
  hookProof,
  inboxProof,
  newChallenge,
  PROOF_HEADER,
  proofMatches,
  type ServerInfo,
} from '../server/hook-auth';
import { cleanMessage, INBOX_POLL_MS, MESSAGE_LISTEN_MS, wakeText } from '../shared/inbox';
import { hello, isAlive, readServerInfo, readStdin } from './hook-client';

/** A little longer than the server holds one poll, so the server always answers first. */
const POLL_TIMEOUT_MS = INBOX_POLL_MS + 5_000;
/** The message (2,000 characters, JSON-escaped) plus the id and proof. */
const MAX_RESPONSE = 32_000;
const SESSION_ID = /^[A-Za-z0-9_-]{1,100}$/;

/** After a 429 the hook waits this long before asking again. */
const BUSY_PAUSE_MS = 5_000;

type Poll =
  | { readonly kind: 'message'; readonly text: string }
  | { readonly kind: 'again' }
  /** Rate limited: ask again after a pause. */
  | { readonly kind: 'later' }
  | { readonly kind: 'stop' };

/** The message only if the server signed it for this poll, this session and this exact text. */
function verified(answer: string, info: ServerInfo, challenge: string, session: string): Poll {
  try {
    const v = JSON.parse(answer) as { id?: unknown; text?: unknown; proof?: unknown };
    if (typeof v.id !== 'string' || typeof v.text !== 'string') return { kind: 'stop' };
    const expected = inboxProof(info.secret, challenge, v.id, session, bodyDigest(v.text));
    const text = cleanMessage(v.text);
    return proofMatches(v.proof, expected) && text ? { kind: 'message', text } : { kind: 'stop' };
  } catch {
    return { kind: 'stop' };
  }
}

/** One long poll: a signed message, "ask again", or stop for good. */
function poll(info: ServerInfo, session: string, started: number): Promise<Poll> {
  const body = JSON.stringify({ session_id: session, started });
  const challenge = newChallenge();
  return new Promise((done) => {
    let settled = false;
    const finish = (p: Poll) => {
      if (!settled) done(p);
      settled = true;
    };
    const req = request(
      {
        host: '127.0.0.1',
        port: info.port,
        method: 'POST',
        path: '/inbox',
        headers: {
          host: `127.0.0.1:${info.port}`,
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
          [CHALLENGE_HEADER]: challenge,
          [PROOF_HEADER]: hookProof(info.secret, challenge, bodyDigest(body)),
        },
        timeout: POLL_TIMEOUT_MS,
      },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (c: string) => {
          text += c;
          if (text.length > MAX_RESPONSE) res.destroy();
        });
        res.on('end', () => {
          if (res.statusCode === 204) return finish({ kind: 'again' });
          if (res.statusCode === 429) return finish({ kind: 'later' });
          if (res.statusCode !== 200) return finish({ kind: 'stop' });
          finish(verified(text, info, challenge, session));
        });
        res.on('error', () => finish({ kind: 'stop' }));
        res.on('close', () => finish({ kind: 'stop' }));
      },
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => finish({ kind: 'stop' }));
    req.end(body);
  });
}

/** Wait for the write to flush: stderr to a pipe can be async, and we exit right after. */
const printErr = (text: string) =>
  new Promise<void>((resolve) => process.stderr.write(text, () => resolve()));

async function main(): Promise<number> {
  try {
    const started = Date.now();
    const text = await readStdin();
    if (!text.trim()) return 0;
    const payload = JSON.parse(text) as { hook_event_name?: unknown; session_id?: unknown };
    if (payload.hook_event_name !== 'Stop') return 0;
    const session = payload.session_id;
    if (typeof session !== 'string' || !SESSION_ID.test(session)) return 0;
    const info = readServerInfo();
    if (!info || !isAlive(info.pid) || (await hello(info)) !== 'ok') return 0;
    // A new poll only while it can end before the listening time is up.
    while (Date.now() - started + POLL_TIMEOUT_MS < MESSAGE_LISTEN_MS) {
      const answer = await poll(info, session, started);
      if (answer.kind === 'stop') return 0;
      if (answer.kind === 'later') await new Promise((r) => setTimeout(r, BUSY_PAUSE_MS));
      if (answer.kind === 'message') {
        await printErr(`${wakeText(answer.text)}\n`);
        return 2;
      }
    }
    return 0;
  } catch {
    // Intentionally silent: the terminal still works as usual.
    return 0;
  }
}

void main().then((code) => process.exit(code));
