import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  doctor,
  ensureEmitter,
  ensurePermissionHook,
  approveOn,
  install,
  setApproveFromScreen,
  setMessages,
  start,
  uninstall,
  type Flags,
} from '../src/cli/commands';
import { hasApproveHook, hasMessageHook, HOOK_EVENTS } from '../src/cli/hooks-config';
import { startServer, type RoomServer } from '../src/server/server';

const flags = (patch: Partial<Flags> = {}): Flags => ({
  yes: true,
  project: false,
  open: false,
  port: 1,
  lan: false,
  messages: null,
  approve: null,
  github: null,
  // Autostart has its own tests (autostart-cmd.test.ts); keep these about the hooks.
  autostart: false,
  startAtLogin: null,
  ...patch,
});
let home = '';
let logs: string[] = [];
const env = { home: process.env.CLAUDE_ROOM_HOME, config: process.env.CLAUDE_CONFIG_DIR };
const settingsFile = () => join(home, '.claude', 'settings.json');
const read = () => JSON.parse(readFileSync(settingsFile(), 'utf8'));

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'claude-room-home-'));
  process.env.CLAUDE_ROOM_HOME = join(home, '.claude-room');
  process.env.CLAUDE_CONFIG_DIR = join(home, '.claude');
  logs = [];
  vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void logs.push(a.join(' ')));
});
afterEach(() => {
  if (env.home === undefined) delete process.env.CLAUDE_ROOM_HOME;
  else process.env.CLAUDE_ROOM_HOME = env.home;
  if (env.config === undefined) delete process.env.CLAUDE_CONFIG_DIR;
  else process.env.CLAUDE_CONFIG_DIR = env.config;
  vi.restoreAllMocks();
});

describe('cli commands', () => {
  it('ensureEmitter copies the hook script into ~/.claude-room', () => {
    const path = ensureEmitter();
    expect(path).toBe(join(home, '.claude-room', 'emit.mjs'));
    expect(existsSync(path)).toBe(true);
  });

  it('install keeps existing hooks, backs up, and is idempotent', async () => {
    mkdirSync(join(home, '.claude'));
    const mine = {
      hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say hi' }] }] },
      model: 'x',
    };
    writeFileSync(settingsFile(), JSON.stringify(mine));
    expect(await install(flags())).toBe(true);
    const s = read();
    expect(s.model).toBe('x');
    expect(s.hooks.Stop[0]).toEqual(mine.hooks.Stop[0]);
    expect(Object.keys(s.hooks)).toEqual(expect.arrayContaining([...HOOK_EVENTS]));
    expect(logs.join('\n')).toMatch(/Backup:/);
    expect(await install(flags())).toBe(true);
    expect(logs.join('\n')).toMatch(/already installed/);
  });

  it('install does nothing without consent', async () => {
    expect(await install(flags({ yes: false }))).toBe(false);
    expect(existsSync(settingsFile())).toBe(false);
  });

  it('refuses to touch broken settings', async () => {
    mkdirSync(join(home, '.claude'));
    writeFileSync(settingsFile(), '{ nope');
    await expect(install(flags())).rejects.toThrow(/not valid JSON/);
    expect(readFileSync(settingsFile(), 'utf8')).toBe('{ nope');
  });

  it('uninstall removes only our hooks', async () => {
    await uninstall(flags());
    expect(logs.join('\n')).toMatch(/No Claude Room hooks/);
    await install(flags());
    await uninstall(flags());
    expect(read()).toEqual({});
    expect(logs.join('\n')).toMatch(/Removed 13/);
  });

  it('doctor reports the setup', async () => {
    await doctor(flags());
    expect(logs.join('\n')).toMatch(/Hooks installed \(none\)/);
    await install(flags());
    const server: RoomServer = await startServer({ port: 0 });
    logs = [];
    vi.stubEnv('CLAUDE_ROOM_PORT', String(server.port));
    await doctor(flags({ port: server.port }));
    vi.unstubAllEnvs();
    await server.close();
    const out = logs.join('\n');
    expect(out).toMatch(/Hooks installed \(global\)/);
    expect(out).toMatch(/Office running on port/);
    expect(out).toMatch(/All good/);
    expect(out).not.toMatch(/✗/);
  });

  it('start does not add settings hooks when the Claude Code plugin is enabled', async () => {
    mkdirSync(join(home, '.claude'));
    writeFileSync(
      settingsFile(),
      JSON.stringify({ enabledPlugins: { 'pixel-room@pixel-room': true } }),
    );
    const server = await startServer({ port: 0 });
    await start(flags({ port: server.port }), 'test');
    await server.close();
    expect(read()).toEqual({ enabledPlugins: { 'pixel-room@pixel-room': true } });
    expect(logs.join('\n')).toMatch(/already running/);
  });

  it('doctor counts the plugin as installed hooks', async () => {
    mkdirSync(join(home, '.claude'));
    writeFileSync(
      settingsFile(),
      JSON.stringify({ enabledPlugins: { 'pixel-room@pixel-room': true } }),
    );
    await doctor(flags());
    expect(logs.join('\n')).toMatch(/✓ Hooks installed \(plugin\)/);
    expect(logs.join('\n')).not.toMatch(/Hook emitter/);
  });

  it('doctor warns when hooks come from both settings and the plugin', async () => {
    await install(flags());
    writeFileSync(
      settingsFile(),
      JSON.stringify({ ...read(), enabledPlugins: { 'pixel-room@local': true } }),
    );
    await doctor(flags());
    expect(logs.join('\n')).toMatch(/✗ Hooks installed twice/);
  });

  it('finds its hooks when CLAUDE_ROOM_HOME is a custom folder', async () => {
    process.env.CLAUDE_ROOM_HOME = join(home, 'custom-room');
    await install(flags());
    await doctor(flags());
    expect(logs.join('\n')).toMatch(/✓ Hooks installed \(global\)/);
    await uninstall(flags());
    expect(read()).toEqual({});
  });

  it('start reports when another Claude Room already runs on the port', async () => {
    await install(flags());
    const server = await startServer({ port: 0 });
    await start(flags({ port: server.port }), 'test');
    await server.close();
    expect(logs.join('\n')).toMatch(/already running/);
  });

  it('start --lan says to restart when a local-only office already runs', async () => {
    await install(flags());
    const server = await startServer({ port: 0 });
    await start(flags({ port: server.port, lan: true }), 'test');
    await server.close();
    expect(logs.join('\n')).toMatch(/--lan/);
  });

  it('start explains a busy port used by something else', async () => {
    await install(flags());
    const other: Server = createServer((_q, r) => r.end());
    await new Promise<void>((r) => other.listen(0, '127.0.0.1', r));
    const port = (other.address() as AddressInfo).port;
    await expect(start(flags({ port }), 'test')).rejects.toThrow(/busy/);
    other.close();
  });

  it('approve from the screen is off by default and opt-in only', async () => {
    await install(flags());
    expect(hasApproveHook(read())).toBe(false);
    expect(ensurePermissionHook()).toBe(join(home, '.claude-room', 'permission.mjs'));
  });

  it('turns approve from the screen on after consent, and off again', async () => {
    await install(flags());
    expect(await setApproveFromScreen(flags({ yes: false }), true)).toBe(false);
    expect(hasApproveHook(read())).toBe(false);
    expect(approveOn()).toBe(false);
    expect(await setApproveFromScreen(flags(), true)).toBe(true);
    expect(hasApproveHook(read())).toBe(true);
    // The settings panel's Opt-ins status reads the same settings.
    expect(approveOn()).toBe(true);
    expect(existsSync(join(home, '.claude-room', 'permission.mjs'))).toBe(true);
    expect(logs.join('\n')).toMatch(/Allow \/ Deny/);
    expect(await setApproveFromScreen(flags(), true)).toBe(true);
    expect(logs.join('\n')).toMatch(/already on/);
    expect(await setApproveFromScreen(flags(), false)).toBe(true);
    expect(hasApproveHook(read())).toBe(false);
    expect(await setApproveFromScreen(flags(), false)).toBe(true);
    expect(logs.join('\n')).toMatch(/already off/);
  });

  it('uninstall also removes the approve hook', async () => {
    await install(flags());
    await setApproveFromScreen(flags(), true);
    expect(existsSync(join(home, '.claude-room', 'permission.mjs'))).toBe(true);
    await uninstall(flags());
    expect(read()).toEqual({});
    expect(existsSync(join(home, '.claude-room', 'permission.mjs'))).toBe(false);
  });

  it('turns messages from the screen on after consent, off again, and uninstall removes it', async () => {
    await install(flags());
    const script = join(home, '.claude-room', 'message.mjs');
    expect(await setMessages(flags({ yes: false }), true)).toBe(false);
    expect(hasMessageHook(read())).toBe(false);
    expect(await setMessages(flags(), true)).toBe(true);
    expect(hasMessageHook(read())).toBe(true);
    const stop = read().hooks.Stop as Array<{ hooks: Array<Record<string, unknown>> }>;
    expect(
      stop.flatMap((e) => e.hooks).find((h) => String(h.command).includes('message.mjs')),
    ).toMatchObject({ async: true, asyncRewake: true });
    expect(existsSync(script)).toBe(true);
    expect(logs.join('\n')).toMatch(/messages\.log/);
    expect(await setMessages(flags(), true)).toBe(true);
    expect(logs.join('\n')).toMatch(/already on/);
    expect(await setMessages(flags(), false)).toBe(true);
    expect(hasMessageHook(read())).toBe(false);
    expect(existsSync(script)).toBe(false);
    await setMessages(flags(), true);
    await uninstall(flags());
    expect(read()).toEqual({});
    expect(existsSync(script)).toBe(false);
  });

  it('turning it off deletes the hook script too', async () => {
    await install(flags());
    await setApproveFromScreen(flags(), true);
    await setApproveFromScreen(flags(), false);
    expect(existsSync(join(home, '.claude-room', 'permission.mjs'))).toBe(false);
  });

  it('tells the user instead of silently rewriting an approve entry they changed', async () => {
    await install(flags());
    await setApproveFromScreen(flags(), true);
    const changed = read();
    changed.hooks.PermissionRequest.at(-1).matcher = 'Bash';
    writeFileSync(settingsFile(), JSON.stringify(changed));
    expect(await setApproveFromScreen(flags({ yes: false }), true)).toBe(false);
    expect(logs.join('\n')).toMatch(/changed by hand/);
    expect(read().hooks.PermissionRequest.at(-1).matcher).toBe('Bash');
    expect(await setApproveFromScreen(flags(), true)).toBe(true);
    expect(read().hooks.PermissionRequest.at(-1).matcher).toBe('*');
  });
});
