import { request } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, type RoomServer } from '../src/server/server';
import { backgroundNote, optInRows, parseOptIns } from '../src/shared/opt-ins';

let server: RoomServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

const get = (path: string, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const port = server?.port ?? 0;
    const req = request(
      { host: '127.0.0.1', port, path, headers: { host: `127.0.0.1:${port}`, ...headers } },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      },
    );
    req.on('error', reject);
    req.end();
  });

describe('opt-in rows for the settings panel', () => {
  it('shows each opt-in with the command that flips it', () => {
    const rows = optInRows({
      approve: true,
      messages: false,
      github: false,
      autostart: false,
      background: false,
    });
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.key)).toEqual(['approve', 'messages', 'github', 'autostart']);
    expect(rows[0]).toMatchObject({
      name: 'Approve from the screen',
      on: true,
      command: 'npx claude-room install --no-approve-from-screen',
    });
    expect(rows[1]?.command).toBe('npx claude-room install --messages-from-screen');
    expect(rows[2]?.command).toBe('npx claude-room install --github');
    expect(rows[2]?.after).toMatch(/restart Claude Room/);
    // The office cannot see a --project install in another folder; the row says so.
    expect(rows[0]?.after).toMatch(/--project in another folder/);
    expect(rows[0]?.after).toMatch(/npx claude-room doctor/);
  });

  it('flips the office starts by itself', () => {
    const off = optInRows({
      approve: false,
      messages: false,
      github: false,
      autostart: false,
      background: false,
    })[3];
    expect(off).toMatchObject({
      key: 'autostart',
      name: 'Office starts by itself',
      on: false,
      command: 'npx claude-room install --autostart',
      after: 'Takes effect with your next Claude Code session.',
    });
    const on = optInRows({
      approve: false,
      messages: false,
      github: false,
      autostart: true,
      background: true,
    })[3];
    expect(on?.command).toBe('npx claude-room install --no-autostart');
    expect(optInRows(null)[3]?.command).toBe(
      'npx claude-room install --autostart (or --no-autostart)',
    );
  });

  it('says "Running in the background." only for an office started in the background', () => {
    const base = { approve: false, messages: false, github: false, autostart: true };
    expect(backgroundNote({ ...base, background: true })).toBe('Running in the background.');
    expect(backgroundNote({ ...base, background: false })).toBeNull();
    expect(backgroundNote(null)).toBeNull();
  });

  it('gives both commands while the status is unknown', () => {
    const rows = optInRows(null);
    expect(rows.every((r) => r.on === null)).toBe(true);
    expect(rows[2]?.command).toBe('npx claude-room install --github (or --no-github)');
  });

  it('accepts only the exact shape from the office', () => {
    const all = {
      approve: true,
      messages: false,
      github: true,
      autostart: true,
      background: false,
    };
    expect(parseOptIns(all)).toEqual(all);
    expect(parseOptIns({ ...all, approve: 'yes' })).toBeNull();
    expect(parseOptIns({ approve: true, messages: false, github: true })).toBeNull();
    expect(parseOptIns(null)).toBeNull();
    expect(parseOptIns('on')).toBeNull();
  });
});

describe('GET /api/opt-ins', () => {
  it('says everything is off by default', async () => {
    server = await startServer({ port: 0, webDir: null });
    const res = await get('/api/opt-ins');
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({
      approve: false,
      messages: false,
      github: false,
      autostart: false,
      background: false,
    });
  });

  it('reports what the office runs with, and asks about approve each time', async () => {
    let approve = false;
    server = await startServer({
      port: 0,
      webDir: null,
      hookSecret: 'a'.repeat(64),
      messages: { logFile: null },
      github: { source: { load: () => Promise.reject(new Error('unused')) } },
      approveOn: () => approve,
    });
    expect(JSON.parse((await get('/api/opt-ins')).body)).toEqual({
      approve: false,
      messages: true,
      github: true,
      autostart: false,
      background: false,
    });
    approve = true;
    expect(JSON.parse((await get('/api/opt-ins')).body).approve).toBe(true);
  });

  it('reports autostart, asked each time, and whether it runs in the background', async () => {
    let autostart = true;
    server = await startServer({
      port: 0,
      webDir: null,
      background: true,
      autostartOn: () => autostart,
    });
    const first = JSON.parse((await get('/api/opt-ins')).body);
    expect(first).toMatchObject({ autostart: true, background: true });
    autostart = false;
    expect(JSON.parse((await get('/api/opt-ins')).body).autostart).toBe(false);
  });

  it('counts an autostart check that throws as off', async () => {
    server = await startServer({
      port: 0,
      webDir: null,
      autostartOn: () => {
        throw new Error('unreadable');
      },
    });
    expect(JSON.parse((await get('/api/opt-ins')).body).autostart).toBe(false);
  });

  it('counts an approve check that throws as off', async () => {
    server = await startServer({
      port: 0,
      webDir: null,
      approveOn: () => {
        throw new Error('settings unreadable');
      },
    });
    expect(JSON.parse((await get('/api/opt-ins')).body).approve).toBe(false);
  });

  it('is never read by another site', async () => {
    server = await startServer({ port: 0, webDir: null });
    const res = await get('/api/opt-ins', { origin: 'http://evil.test' });
    expect(res.status).toBe(403);
  });
});
