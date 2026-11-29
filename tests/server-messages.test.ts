import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  bodyDigest,
  CHALLENGE_HEADER,
  hookProof,
  inboxProof,
  newChallenge,
  PROOF_HEADER,
  proofMatches,
} from '../src/server/hook-auth';
import { startServer, type RoomServer, type RoomServerOptions } from '../src/server/server';
import { hooks } from './fixtures/hooks';
import { expectMode } from './helpers/mode';

const SECRET = 'f'.repeat(64);
const SESSION = 'sess-1';
let server: RoomServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

interface Res {
  status: number;
  body: string;
}

const http = (
  port: number,
  method: string,
  path: string,
  body?: string,
  headers: Record<string, string> = {},
): Promise<Res> =>
  new Promise((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port, method, path, headers: { host: `localhost:${port}`, ...headers } },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: data }));
      },
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });

const SAME = { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'empty' };
const JSON_CT = { 'content-type': 'application/json' };

const boot = async (opts: RoomServerOptions = {}) => {
  const home = mkdtempSync(join(tmpdir(), 'claude-room-messages-'));
  const logFile = join(home, 'messages.log');
  server = await startServer({
    port: 0,
    hookSecret: SECRET,
    messages: { logFile, pollMs: 300 },
    ...opts,
  });
  const port = server.port;
  const token = (
    JSON.parse((await http(port, 'GET', '/api/bootstrap', undefined, SAME)).body) as {
      token: string;
    }
  ).token;
  return { port, token, logFile };
};

const event = (port: number, payload: unknown) =>
  http(port, 'POST', '/event', JSON.stringify(payload), JSON_CT);

/** The page sending: same-origin fetch, exact Origin, page token. */
const pagePost = (port: number, token: string, path: string, body: unknown, extra = {}) =>
  http(port, 'POST', path, JSON.stringify(body), {
    ...SAME,
    ...JSON_CT,
    origin: `http://localhost:${port}`,
    'x-claude-room-token': token,
    ...extra,
  });

const sendMsg = (port: number, token: string, text: string, session = SESSION) =>
  pagePost(port, token, '/api/message', { session, text });

/** One long poll as the message hook makes it. */
const poll = (port: number, started = Date.now(), secret = SECRET, session = SESSION) => {
  const body = JSON.stringify({ session_id: session, started });
  const challenge = newChallenge();
  return http(port, 'POST', '/inbox', body, {
    ...JSON_CT,
    [CHALLENGE_HEADER]: challenge,
    [PROOF_HEADER]: hookProof(secret, challenge, bodyDigest(body)),
  }).then((res) => ({ ...res, challenge }));
};

const logLines = (file: string) =>
  readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as Record<string, unknown>);

describe('messages from the screen: server routes', () => {
  it('hands a message to the waiting hook, signed for that poll, session and text', async () => {
    const { port, token, logFile } = await boot();
    await event(port, hooks.sessionStart);
    const waiting = poll(port);
    await new Promise((r) => setTimeout(r, 50));
    const sent = await sendMsg(port, token, 'please also run the linter');
    expect(sent.status).toBe(201);
    const got = await waiting;
    expect(got.status).toBe(200);
    const body = JSON.parse(got.body) as { id: string; text: string; proof: string };
    expect(body.text).toBe('please also run the linter');
    const expected = inboxProof(SECRET, got.challenge, body.id, SESSION, bodyDigest(body.text));
    expect(proofMatches(body.proof, expected)).toBe(true);
    const lines = logLines(logFile);
    expect(lines.map((l) => l.outcome)).toEqual(['sent', 'delivered']);
    expect(lines[0]).toMatchObject({ id: body.id, session: SESSION, via: 'screen', length: 26 });
    expectMode(logFile, 0o600);
  });

  it('keeps a message for a busy agent and delivers it on the next poll', async () => {
    const { port, token } = await boot();
    await event(port, hooks.sessionStart);
    expect((await sendMsg(port, token, 'next: update the README')).status).toBe(201);
    expect((await sendMsg(port, token, 'and another')).status).toBe(409);
    const got = await poll(port);
    expect(JSON.parse(got.body)).toMatchObject({ text: 'next: update the README' });
  });

  it('answers 204 when nothing arrives within one poll', async () => {
    const { port } = await boot();
    await event(port, hooks.sessionStart);
    expect((await poll(port)).status).toBe(204);
  });

  it('tells the hook to stop when the user types in the terminal', async () => {
    const { port } = await boot();
    await event(port, hooks.sessionStart);
    const started = Date.now() - 1_000;
    const waiting = poll(port, started);
    await new Promise((r) => setTimeout(r, 50));
    await event(port, hooks.prompt);
    expect((await waiting).status).toBe(410);
    expect((await poll(port, started)).status).toBe(410);
  });

  it('only a prompt the user typed in the main session stops the hook', async () => {
    const { port, token } = await boot();
    await event(port, hooks.sessionStart);
    const started = Date.now() - 1_000;
    const waiting = poll(port, started);
    await new Promise((r) => setTimeout(r, 50));
    // A helper's prompt and the one Claude Code makes when the hook wakes it change nothing.
    await event(port, { ...hooks.prompt, agent_id: 'agent-a1' });
    await event(port, { ...hooks.prompt, prompt: '<task-notification>\nStop hook feedback' });
    await sendMsg(port, token, 'still listening');
    expect((await waiting).status).toBe(200);
  });

  it('says whether the agent is mid-turn', async () => {
    const root = mkdtempSync(join(tmpdir(), 'claude-room-messages-projects-'));
    const { port } = await boot({ transcripts: { root, debounceMs: 0 } });
    await event(port, hooks.sessionStart);
    await event(port, hooks.prompt);
    const busy = await http(port, 'GET', `/api/conversation?session=${SESSION}`);
    expect(JSON.parse(busy.body)).toMatchObject({ inbox: { busy: true } });
    await event(port, hooks.stop);
    const idle = await http(port, 'GET', `/api/conversation?session=${SESSION}`);
    expect(JSON.parse(idle.body)).toMatchObject({ inbox: { busy: false } });
  });

  it('withdraws the waiting message when the session ends, and logs it', async () => {
    const { port, token, logFile } = await boot();
    await event(port, hooks.sessionStart);
    await sendMsg(port, token, 'left behind');
    await event(port, hooks.sessionEnd);
    expect(logLines(logFile).map((l) => l.outcome)).toEqual(['sent', 'cancelled']);
  });

  it('lets the page withdraw a waiting message', async () => {
    const { port, token } = await boot();
    await event(port, hooks.sessionStart);
    const { id } = JSON.parse((await sendMsg(port, token, 'oops')).body) as { id: string };
    const cancel = (body: unknown) => pagePost(port, token, '/api/message/cancel', body);
    expect((await cancel({ session: SESSION, id })).status).toBe(204);
    expect((await cancel({ session: SESSION, id })).status).toBe(404);
    expect((await cancel({ session: SESSION, id: 'nope' })).status).toBe(400);
    expect((await poll(port)).status).toBe(204);
  });

  it('shows the inbox in the conversation reply', async () => {
    const root = mkdtempSync(join(tmpdir(), 'claude-room-messages-projects-'));
    const file = join(root, `${SESSION}.jsonl`);
    writeFileSync(file, '');
    const { port, token } = await boot({ transcripts: { root, debounceMs: 0 } });
    await event(port, { ...hooks.sessionStart, transcript_path: file });
    await sendMsg(port, token, 'hello from the page');
    const res = await http(port, 'GET', `/api/conversation?session=${SESSION}`);
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({
      inbox: { listening: false, items: [{ text: 'hello from the page', status: 'waiting' }] },
    });
  });

  it('offers the inbox before the transcript exists (404 carries it, only for a known agent)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'claude-room-messages-projects-'));
    const { port } = await boot({ transcripts: { root, debounceMs: 0 } });
    await event(port, hooks.sessionStart);
    const res = await http(port, 'GET', `/api/conversation?session=${SESSION}`);
    expect(res.status).toBe(404);
    expect(JSON.parse(res.body)).toMatchObject({ inbox: { listening: false, items: [] } });
    const other = await http(port, 'GET', '/api/conversation?session=someone-else');
    expect(JSON.parse(other.body)).not.toHaveProperty('inbox');
  });

  it('refuses messages that are empty, too long, have control characters or no agent', async () => {
    const { port, token } = await boot();
    await event(port, hooks.sessionStart);
    expect((await sendMsg(port, token, '   ')).status).toBe(400);
    expect((await sendMsg(port, token, 'x'.repeat(2_001))).status).toBe(400);
    expect((await sendMsg(port, token, 'hi \u001b[2J')).status).toBe(400);
    expect((await sendMsg(port, token, 'hi', 'no-such-session')).status).toBe(404);
    expect((await sendMsg(port, token, 'hi', '../../etc')).status).toBe(400);
  });

  it('refuses the page without the exact origin, a same-origin fetch or the token', async () => {
    const { port, token } = await boot();
    await event(port, hooks.sessionStart);
    const body = { session: SESSION, text: 'hi' };
    const evil = { origin: 'http://evil.example' };
    expect((await pagePost(port, token, '/api/message', body, evil)).status).toBe(403);
    const crossSite = { 'sec-fetch-site': 'cross-site' };
    expect((await pagePost(port, token, '/api/message', body, crossSite)).status).toBe(403);
    expect((await pagePost(port, 'a'.repeat(64), '/api/message', body)).status).toBe(403);
    const asForm = { 'content-type': 'text/plain' };
    expect((await pagePost(port, token, '/api/message', body, asForm)).status).toBe(415);
  });

  it('refuses a poll without the secret, from a browser or with a replayed challenge', async () => {
    const { port } = await boot();
    expect((await poll(port, Date.now(), 'a'.repeat(64))).status).toBe(403);
    const body = JSON.stringify({ session_id: SESSION, started: Date.now() });
    const challenge = newChallenge();
    const headers = {
      ...JSON_CT,
      [CHALLENGE_HEADER]: challenge,
      [PROOF_HEADER]: hookProof(SECRET, challenge, bodyDigest(body)),
    };
    const fromPage = { ...headers, origin: `http://localhost:${port}` };
    expect((await http(port, 'POST', '/inbox', body, fromPage)).status).toBe(403);
    expect((await http(port, 'POST', '/inbox', body, headers)).status).toBe(204);
    expect((await http(port, 'POST', '/inbox', body, headers)).status).toBe(403);
  });

  it('has no message routes when messages are off', async () => {
    server = await startServer({ port: 0, hookSecret: SECRET });
    const port = server.port;
    expect((await poll(port)).status).toBe(405);
    const res = await http(port, 'POST', '/api/message', '{}', { ...SAME, ...JSON_CT });
    expect(res.status).toBe(405);
  });

  it('fails closed when the message log cannot be written', async () => {
    const home = mkdtempSync(join(tmpdir(), 'claude-room-messages-'));
    // A directory where the log file should be: every append fails.
    const logFile = join(home, 'messages.log');
    mkdirSync(logFile);
    const { port, token } = await boot({ messages: { logFile, pollMs: 300 } });
    await event(port, hooks.sessionStart);
    expect((await sendMsg(port, token, 'hi')).status).toBe(500);
    expect((await poll(port)).status).toBe(204);
  });
});
