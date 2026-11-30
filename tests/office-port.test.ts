import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordedPort } from '../src/cli/office-port';

const SECRET = 'a'.repeat(64);
let home = '';

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'claude-room-office-port-'));
  vi.stubEnv('CLAUDE_ROOM_HOME', join(home, '.claude-room'));
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

const record = (text: string) => {
  mkdirSync(join(home, '.claude-room'), { recursive: true });
  writeFileSync(join(home, '.claude-room', 'server.json'), text);
};

/** A pid that surely no longer exists: a child that has already exited. */
const deadPid = (): number => spawnSync(process.execPath, ['-e', '0']).pid ?? 999_999;

describe('recordedPort', () => {
  it('reads the port the running office for this home wrote to its server.json', () => {
    record(JSON.stringify({ secret: SECRET, port: 4807, pid: process.pid }));
    expect(recordedPort()).toBe(4807);
  });

  it('ignores a server.json left by an office that is no longer running', () => {
    record(JSON.stringify({ secret: SECRET, port: 4807, pid: deadPid() }));
    expect(recordedPort()).toBeNull();
  });

  it('is null with no server.json or a broken one', () => {
    expect(recordedPort()).toBeNull();
    record('not json');
    expect(recordedPort()).toBeNull();
  });
});
