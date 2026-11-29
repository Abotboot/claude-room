import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, type RoomServer } from '../src/server/server';
import { hooks } from './fixtures/hooks';
import { assistantLine } from './fixtures/transcript';

let server: RoomServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

const http = (port: number, method: string, path: string, body?: string) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const headers = {
      host: `127.0.0.1:${port}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    };
    const req = request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: data }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
const get = async (port: number, path: string) => {
  const r = await http(port, 'GET', path);
  return { status: r.status, json: r.status === 200 ? JSON.parse(r.body) : null };
};

const prompt = (text: string) =>
  JSON.stringify({
    type: 'user',
    timestamp: '2026-01-01T00:00:00.000Z',
    message: { content: text },
  });

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'claude-room-projects-'));
  mkdirSync(join(root, 'p'));
  const file = join(root, 'p', 'sess-1.jsonl');
  writeFileSync(file, `${prompt('fix the login bug')}\n`);
  return { root, file };
}

describe('GET /api/conversation', () => {
  it('shows the session conversation and only what is new after that', async () => {
    const { root, file } = setup();
    server = await startServer({ port: 0, transcripts: { root, debounceMs: 0 } });
    await http(
      server.port,
      'POST',
      '/event',
      JSON.stringify({ ...hooks.sessionStart, transcript_path: file }),
    );

    const first = await get(server.port, '/api/conversation?session=sess-1');
    expect(first.status).toBe(200);
    expect(first.json.entries).toMatchObject([{ kind: 'you', text: 'fix the login bug' }]);

    const same = await get(
      server.port,
      `/api/conversation?session=sess-1&since=${first.json.size}`,
    );
    expect(same.json).toEqual({ size: first.json.size, unchanged: true });

    appendFileSync(file, `${assistantLine({ content: [{ type: 'text', text: 'On it.' }] })}\n`);
    const next = await get(
      server.port,
      `/api/conversation?session=sess-1&since=${first.json.size}`,
    );
    expect(next.json.entries.map((e: { text: string }) => e.text)).toEqual([
      'fix the login bug',
      'On it.',
    ]);
  });

  it('404 for a session it never saw, 400 for a bad id, 503 when transcripts are off', async () => {
    const { root } = setup();
    server = await startServer({ port: 0, transcripts: { root, debounceMs: 0 } });
    expect((await get(server.port, '/api/conversation?session=nope')).status).toBe(404);
    expect((await get(server.port, '/api/conversation?session=../../x')).status).toBe(400);
    await server.close();
    server = await startServer({ port: 0 });
    expect((await get(server.port, '/api/conversation?session=sess-1')).status).toBe(503);
  });

  it('never opens a transcript outside the projects root', async () => {
    const { root } = setup();
    const outside = join(mkdtempSync(join(tmpdir(), 'claude-room-elsewhere-')), 'sess-1.jsonl');
    writeFileSync(outside, `${prompt('secret elsewhere')}\n`);
    server = await startServer({ port: 0, transcripts: { root, debounceMs: 0 } });
    await http(
      server.port,
      'POST',
      '/event',
      JSON.stringify({ ...hooks.sessionStart, transcript_path: outside }),
    );
    const r = await http(server.port, 'GET', '/api/conversation?session=sess-1');
    expect(r.status).toBe(404);
    expect(r.body).not.toContain('secret');
  });
});

describe('conversation reader', () => {
  it('reads only the end of a big transcript, from a whole line', async () => {
    const { createConversationReader } = await import('../src/server/conversation-reader');
    const { root, file } = setup();
    const filler = `${prompt(`old ${'é'.repeat(1_000)}`)}\n`.repeat(1_500); // ~3 MB
    writeFileSync(file, `${filler}${prompt('latest — ✓')}\n`);
    const reply = await createConversationReader(root).read(file, null);
    const entries = reply && 'entries' in reply ? reply.entries : [];
    expect(entries.at(-1)).toMatchObject({ kind: 'you', text: 'latest — ✓' });
    expect(entries.every((e) => e.kind === 'you' && !e.text.includes('�'))).toBe(true);
  });

  it('starts over when the transcript was rewritten shorter', async () => {
    const { createConversationReader } = await import('../src/server/conversation-reader');
    const { root, file } = setup();
    const reader = createConversationReader(root);
    await reader.read(file, null);
    writeFileSync(file, `${prompt('new start')}\n`);
    const reply = await reader.read(file, null);
    expect(
      reply && 'entries' in reply && reply.entries.map((e) => e.kind === 'you' && e.text),
    ).toEqual(['new start']);
  });
});
