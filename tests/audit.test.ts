import { chmodSync, existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { appendAudit, prepareAuditFile } from '../src/server/audit';

const tmp = () => mkdtempSync(join(tmpdir(), 'claude-room-audit-'));

describe('audit log', () => {
  it('creates the room dir private and tightens an existing log to 0600', () => {
    const file = join(tmp(), 'room', 'approvals.log');
    prepareAuditFile(file);
    expect(statSync(join(file, '..')).mode & 0o777).toBe(0o700);
    writeFileSync(file, 'old\n');
    chmodSync(file, 0o644);
    prepareAuditFile(file);
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it('appends lines with mode 0600', () => {
    const file = join(tmp(), 'approvals.log');
    appendAudit(file, 'a\n');
    appendAudit(file, 'b\n');
    expect(readFileSync(file, 'utf8')).toBe('a\nb\n');
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it('rotates to .1 once the log gets too big', () => {
    const file = join(tmp(), 'approvals.log');
    appendAudit(file, 'x'.repeat(20), 10);
    appendAudit(file, 'new\n', 10);
    expect(readFileSync(`${file}.1`, 'utf8')).toBe('x'.repeat(20));
    expect(readFileSync(file, 'utf8')).toBe('new\n');
  });

  it('throws when it cannot write, so the caller can fail closed', () => {
    expect(() => appendAudit(join('/nonexistent-dir', 'x', 'a.log'), 'a\n')).toThrow();
    expect(() => prepareAuditFile(join('/nonexistent-dir', 'x', 'a.log'))).not.toThrow();
    expect(existsSync('/nonexistent-dir')).toBe(false);
  });
});
