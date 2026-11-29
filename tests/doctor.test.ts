import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { doctorChecks, type Check, type DoctorFacts } from '../src/cli/doctor-checks';
import { gatherFacts, onPath, printCheck } from '../src/cli/doctor';
import { listening, portStatus } from '../src/cli/probe';
import { install, setApproveFromScreen, setMessages, type Flags } from '../src/cli/commands';
import { setGithub } from '../src/cli/github-cmd';

const healthy: DoctorFacts = {
  node: '20.1.0',
  settings: [{ file: '/h/.claude/settings.json', error: null }],
  emitter: { path: '/h/.claude-room/emit.mjs', exists: true },
  hooks: { global: true, project: false, plugin: false },
  approve: { on: false, changed: false, scriptExists: false, auditLog: '/h/approvals.log' },
  messages: { on: false, changed: false, scriptExists: false, log: '/h/messages.log' },
  github: { on: false, broken: false, ghFound: false },
  port: { checked: 4777, hooks: 4777, fallback: 4777 },
  server: 'office',
  serverInfo: null,
  autostart: { on: false, appVersion: null, loginItem: false, version: '1.2.3' },
};
const run = (patch: Partial<DoctorFacts>): Check[] => doctorChecks({ ...healthy, ...patch });
const fails = (checks: Check[]) => checks.filter((c) => c.status === 'fail');
const only = (patch: Partial<DoctorFacts>): Check => {
  const f = fails(run(patch));
  expect(f.map((c) => c.text)).toHaveLength(1);
  return f[0] as Check;
};

describe('doctor checks', () => {
  it('a healthy setup has nothing to fix, and every opt-in says how to turn it on', () => {
    const checks = run({});
    expect(fails(checks)).toEqual([]);
    const infos = checks.filter((c) => c.status === 'info').map((c) => c.fix);
    expect(infos).toEqual([
      'Turn on: npx claude-room install --approve-from-screen',
      'Turn on: npx claude-room install --messages-from-screen',
      'Turn on: npx claude-room install --github',
    ]);
  });

  it('every problem comes with a fix', () => {
    const broken: Partial<DoctorFacts>[] = [
      { node: '16.20.0' },
      { settings: [{ file: '/s.json', error: 'bad' }] },
      { emitter: { path: '/e.mjs', exists: false } },
      { hooks: { global: false, project: false, plugin: false } },
      { hooks: { global: true, project: false, plugin: true } },
      { port: { checked: 4778, hooks: 4777, fallback: 4777 } },
      { server: 'other' },
      { server: 'nothing' },
      {
        approve: { ...healthy.approve, on: true, changed: true },
        serverInfo: { port: 4777, alive: true },
      },
      { approve: { ...healthy.approve, on: true }, serverInfo: { port: 4777, alive: true } },
      { messages: { ...healthy.messages, changed: true } },
      { messages: { ...healthy.messages, on: true }, serverInfo: { port: 4777, alive: true } },
      { github: { on: false, broken: true, ghFound: false } },
      { github: { on: true, broken: false, ghFound: false } },
      { loginItem: 'node-missing' },
      { autostart: { ...healthy.autostart, on: true } },
    ];
    for (const patch of broken) {
      const c = only(patch);
      expect(c.fix.length).toBeGreaterThan(10);
    }
  });

  it('does not call autostart on when it is blocked, and flags a failed start', () => {
    const line = (patch: Partial<DoctorFacts>) =>
      run(patch).find((c) => c.text.startsWith('Office starts by itself')) as Check;
    const on = { ...healthy.autostart, on: true, appVersion: '1.2.3' };
    const blocked = line({ autostart: { ...on, blocked: true } });
    expect(blocked.status).toBe('info');
    expect(blocked.text).toContain('stays off while CLAUDE_ROOM_HOME or CLAUDE_CONFIG_DIR is set');
    const failed = line({ autostart: { ...on, failed: { log: '/r/office.log' } } });
    expect(failed.status).toBe('fail');
    expect(failed.fix).toContain('/r/office.log');
  });

  it('says whether the office starts by itself, and fixes a missing or old copy', () => {
    const line = (patch: Partial<DoctorFacts>) =>
      run(patch).find((c) => c.text.startsWith('Office starts by itself')) as Check;
    const off = line({});
    expect(off.status).toBe('ok');
    expect(off.text).toBe('Office starts by itself: off');
    expect(off.fix).toBe('Turn on: npx claude-room install --autostart');

    const fine = line({ autostart: { ...healthy.autostart, on: true, appVersion: '1.2.3' } });
    expect(fine.status).toBe('ok');
    expect(fine.fix).toBe('Turn off: npx claude-room install --no-autostart');

    const missing = only({ autostart: { ...healthy.autostart, on: true, appVersion: null } });
    expect(missing.text).toMatch(/copy of the office is missing/);
    expect(missing.fix).toBe('Run: npx claude-room install --autostart');
    const old = only({ autostart: { ...healthy.autostart, on: true, appVersion: '1.0.0' } });
    expect(old.text).toMatch(/copy of the office is old/);
    expect(old.fix).toBe('Run: npx claude-room install --autostart');
    // An older doctor (say a cached npx) must not call a newer copy old, nor offer a downgrade.
    const newer = line({ autostart: { ...healthy.autostart, on: true, appVersion: '9.0.0' } });
    expect(newer.status).toBe('ok');
    expect(newer.fix).toBe('Turn off: npx claude-room install --no-autostart');
    const newerLogin = run({
      autostart: { ...healthy.autostart, loginItem: true, appVersion: '9.0.0' },
    });
    expect(fails(newerLogin)).toEqual([]);

    // Start at login runs the same copy, so it needs it too.
    const login = only({ autostart: { ...healthy.autostart, loginItem: true } });
    expect(login.fix).toBe('Run: npx claude-room install --start-at-login');
  });

  it('says nothing about a working login item', () => {
    expect(fails(run({ loginItem: 'on' }))).toEqual([]);
    expect(only({ loginItem: 'node-missing' }).fix).toBe(
      'Run: npx claude-room install --start-at-login',
    );
  });

  it('names the exact commands', () => {
    expect(only({ node: '18.17.0' }).fix).toMatch(/Node 18\.18 or newer/);
    expect(only({ hooks: { global: false, project: false, plugin: false } }).fix).toBe(
      'Run: npx claude-room install (or install the pixel-room plugin)',
    );
    expect(
      only({ server: 'nothing', port: { checked: 4790, hooks: 4790, fallback: 4777 } }).fix,
    ).toBe('Start the office: npx claude-room --port 4790');
    expect(only({ server: 'other' }).fix).toBe(
      'Start on a free port: npx claude-room --port 4778, and set CLAUDE_ROOM_PORT=4778 where you run Claude Code',
    );
    expect(only({ port: { checked: 4778, hooks: 4777, fallback: 4777 } }).fix).toMatch(
      /CLAUDE_ROOM_PORT=4778 .*--port 4777/,
    );
    expect(only({ github: { on: true, broken: false, ghFound: false } }).fix).toMatch(
      /cli\.github\.com, then run: gh auth login/,
    );
  });

  it('the plugin alone needs no emitter in the room folder', () => {
    const checks = run({
      hooks: { global: false, project: false, plugin: true },
      emitter: { path: '/e.mjs', exists: false },
    });
    expect(fails(checks)).toEqual([]);
    expect(checks.some((c) => c.text === 'Hooks installed (plugin)')).toBe(true);
  });

  it('checks server.json only while the office runs with an opt-in hook on', () => {
    const on = { approve: { ...healthy.approve, on: true, scriptExists: true } };
    expect(only(on).text).toMatch(/server.json is missing/);
    expect(only({ ...on, serverInfo: { port: 4777, alive: false } }).text).toMatch(
      /no longer running/,
    );
    expect(only({ ...on, serverInfo: { port: 4800, alive: true } }).fix).toMatch(/Ctrl\+C/);
    expect(fails(run({ ...on, serverInfo: { port: 4777, alive: true } }))).toEqual([]);
    // Not running: the only fix is to start it.
    expect(only({ ...on, server: 'nothing' }).text).toMatch(/Nothing answers/);
  });

  it('an opt-in that is on says how to turn it off', () => {
    const checks = run({
      messages: { ...healthy.messages, on: true, scriptExists: true },
      github: { on: true, broken: false, ghFound: true },
      serverInfo: { port: 4777, alive: true },
    });
    expect(fails(checks)).toEqual([]);
    const fixes = checks.map((c) => c.fix);
    expect(fixes).toContain('Turn off: npx claude-room install --no-messages-from-screen');
    expect(fixes).toContain('Turn off: npx claude-room install --no-github');
  });
});

describe('doctor facts', () => {
  let home = '';
  const logs: string[] = [];
  const flags: Flags = {
    yes: true,
    project: false,
    open: false,
    port: 1,
    lan: false,
    approve: null,
    messages: null,
    github: null,
    autostart: false,
    startAtLogin: null,
  };
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'claude-room-doctor-'));
    vi.stubEnv('CLAUDE_ROOM_HOME', join(home, '.claude-room'));
    vi.stubEnv('CLAUDE_CONFIG_DIR', join(home, '.claude'));
    logs.length = 0;
    vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void logs.push(a.join(' ')));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    rmSync(home, { recursive: true, force: true });
  });

  it('sees each opt-in turned on', async () => {
    await install(flags);
    await setApproveFromScreen(flags, true);
    await setMessages(flags, true);
    await setGithub({ yes: true }, true);
    const f = await gatherFacts(1, '1');
    expect(f.hooks.global).toBe(true);
    expect(f.approve).toMatchObject({ on: true, changed: false, scriptExists: true });
    expect(f.messages).toMatchObject({ on: true, changed: false, scriptExists: true });
    expect(f.github.on).toBe(true);
    expect(f.port).toEqual({ checked: 1, hooks: 1, fallback: 4777 });
    expect(f.server).toBe('nothing');
    expect(f.autostart).toMatchObject({ on: false, appVersion: null, loginItem: false });
  });

  it('reads the version of the app copy', async () => {
    const app = join(home, '.claude-room', 'app');
    mkdirSync(app, { recursive: true });
    writeFileSync(join(home, '.claude-room', 'autostart.json'), '{"version":1,"enabled":true}');
    writeFileSync(join(app, 'version.txt'), '9.9.9');
    expect((await gatherFacts(1)).autostart).toMatchObject({ on: true, appVersion: null });
    writeFileSync(join(app, 'office.mjs'), '');
    expect((await gatherFacts(1)).autostart).toMatchObject({ on: true, appVersion: '9.9.9' });
  });

  it('reports a broken settings file instead of crashing', async () => {
    mkdirSync(join(home, '.claude'), { recursive: true });
    writeFileSync(join(home, '.claude', 'settings.json'), '{ nope');
    const f = await gatherFacts(1);
    expect(f.settings[0]?.error).toMatch(/not valid JSON/);
    expect(f.port.hooks).toBe(4777);
  });

  it('tells a broken GitHub setting from an off one', async () => {
    mkdirSync(join(home, '.claude-room'), { recursive: true });
    const file = join(home, '.claude-room', 'github.json');
    writeFileSync(file, 'garbage');
    expect((await gatherFacts(1)).github.broken).toBe(true);
    writeFileSync(file, JSON.stringify({ version: 1, enabled: false }));
    expect((await gatherFacts(1)).github.broken).toBe(false);
  });

  it('finds commands on PATH without running them', () => {
    const bin = join(home, 'bin');
    mkdirSync(bin);
    // Windows finds commands by extension (gh.cmd); elsewhere by the executable bit.
    const file = process.platform === 'win32' ? 'gh.cmd' : 'gh';
    writeFileSync(join(bin, file), '#!/bin/sh\nexit 1\n');
    chmodSync(join(bin, file), 0o755);
    expect(onPath('gh', bin)).toBe(true);
    expect(onPath('gh', join(home, 'nowhere'))).toBe(false);
    expect(onPath('gh', '')).toBe(false);
  });

  it('prints a fix next to every problem', () => {
    printCheck({ status: 'fail', text: 'Broken', fix: 'Do this' });
    printCheck({ status: 'ok', text: 'Fine', fix: '' });
    expect(logs[0]).toMatch(/✗ Broken .*→ Do this/);
    expect(logs[1]).toMatch(/✓ Fine$/);
  });
});

describe('port probe', () => {
  let other: Server | null = null;
  afterEach(() => new Promise<void>((done) => (other ? other.close(() => done()) : done())));

  it('tells another program on the port from a free port', async () => {
    other = createServer((s) => {
      // The probe hangs up as soon as it knows: that reset is expected here.
      s.on('error', () => undefined);
      // Read (and drop) the request, or the server never sees the probe hang up.
      s.resume();
      s.end('HTTP/1.1 200 OK\r\n\r\nhello');
    });
    await new Promise<void>((done) => other?.listen(0, '127.0.0.1', done));
    const port = (other.address() as { port: number }).port;
    expect(await portStatus(port)).toBe('other');
    await new Promise<void>((done) => other?.close(() => done()));
    other = null;
    expect(await listening(port)).toBe(false);
    expect(await portStatus(port)).toBe('nothing');
  });
});
