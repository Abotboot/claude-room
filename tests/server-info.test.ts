import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseServerInfo } from '../src/server/hook-auth';
import { publishServerInfo, removeServerInfo } from '../src/cli/server-info';

let room = '';
const saved = process.env.CLAUDE_ROOM_HOME;
beforeEach(() => {
  room = join(mkdtempSync(join(tmpdir(), 'claude-room-info-')), 'room');
  process.env.CLAUDE_ROOM_HOME = room;
});
afterEach(() => {
  if (saved === undefined) delete process.env.CLAUDE_ROOM_HOME;
  else process.env.CLAUDE_ROOM_HOME = saved;
});

describe('server.json (the secret the permission hook proves it knows)', () => {
  it('writes a fresh secret and the port, private to the user', () => {
    const secret = publishServerInfo(4799);
    const file = join(room, 'server.json');
    expect(parseServerInfo(readFileSync(file, 'utf8'))).toEqual({
      secret,
      port: 4799,
      pid: process.pid,
    });
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(statSync(room).mode & 0o777).toBe(0o700);
    expect(publishServerInfo(4799)).not.toBe(secret);
  });

  it('forces an existing room dir to 0700', () => {
    mkdirSync(room, { recursive: true });
    chmodSync(room, 0o755);
    publishServerInfo(1);
    expect(statSync(room).mode & 0o777).toBe(0o700);
  });

  it('is removed on stop, but only if it is still ours', () => {
    const first = publishServerInfo(1);
    const second = publishServerInfo(2);
    removeServerInfo(first);
    expect(existsSync(join(room, 'server.json'))).toBe(true);
    removeServerInfo(second);
    expect(existsSync(join(room, 'server.json'))).toBe(false);
    expect(() => removeServerInfo(second)).not.toThrow();
  });
});
