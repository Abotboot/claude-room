import {
  chmodSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readSettings, writeSettingsWithBackup } from '../src/cli/settings-file';

const tmp = () => mkdtempSync(join(tmpdir(), 'claude-room-'));

describe('settings file', () => {
  it('treats a missing file as empty settings', () => {
    expect(readSettings(join(tmp(), 'nope.json'))).toEqual({ exists: false, settings: {} });
  });

  it('refuses invalid JSON with a clear message', () => {
    const f = join(tmp(), 'settings.json');
    writeFileSync(f, '{ broken');
    expect(() => readSettings(f)).toThrow(/not valid JSON/);
  });

  it('backs up then writes', () => {
    const dir = tmp();
    const f = join(dir, 'settings.json');
    writeFileSync(f, '{"a":1}');
    const backup = writeSettingsWithBackup(f, { a: 2 }, 1234);
    expect(backup).toBe(`${f}.bak-1234`);
    expect(readFileSync(backup as string, 'utf8')).toBe('{"a":1}');
    expect(JSON.parse(readFileSync(f, 'utf8'))).toEqual({ a: 2 });
    expect(readdirSync(dir).filter((n) => n.includes('.tmp'))).toEqual([]);
  });

  it('creates the folder and skips backup for a new file', () => {
    const f = join(tmp(), 'sub', 'settings.json');
    expect(writeSettingsWithBackup(f, { a: 1 }, 1)).toBeNull();
    expect(readFileSync(f, 'utf8')).toBe('{\n  "a": 1\n}\n');
  });

  it('keeps a symlinked settings file a symlink and updates the file it points to', () => {
    const dir = tmp();
    const real = join(dir, 'dotfiles-settings.json');
    const link = join(dir, 'settings.json');
    writeFileSync(real, '{"a":1}');
    symlinkSync(real, link);
    writeSettingsWithBackup(link, { a: 2 }, 7);
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(JSON.parse(readFileSync(real, 'utf8'))).toEqual({ a: 2 });
    expect(readFileSync(`${link}.bak-7`, 'utf8')).toBe('{"a":1}');
  });

  it.skipIf(process.platform === 'win32')(
    'keeps the permissions of a private settings file',
    () => {
      const f = join(tmp(), 'settings.json');
      writeFileSync(f, '{}');
      chmodSync(f, 0o600);
      writeSettingsWithBackup(f, { env: { X: '1' } }, 1);
      expect(statSync(f).mode & 0o777).toBe(0o600);
    },
  );
});
