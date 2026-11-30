import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isScannable, scanText } from '../tools/hygiene';

const ROOT = join(__dirname, '..');

// Sample data is assembled at runtime so this file never trips the repo-wide scan below.
const j = (...parts: string[]): string => parts.join('');
const MAC_HOME = j('/Us', 'ers/alice/projects/app');
const LINUX_HOME = j('/ho', 'me/alice/app');
const WIN_HOME = j('C:\\Us', 'ers\\Alice\\app');
const EMAIL = j('alice', '@', 'mail.io');
const GH_TOKEN = j('gh', 'p_', 'aB1cD2eF3gH4iJ5kL6mN7oP8qR9sT0uV1wX2');
const ANT_KEY = j('sk-', 'ant-', 'api03-aaaaaaaaaaaaaaaaaaaaaaaa');
const AWS_KEY = j('AK', 'IA', 'ABCDEFGHIJKLMNOP');
const PEM = j('-----BEGIN ', 'RSA PRIVATE KEY-----');

describe('scanText', () => {
  it('flags personal home directories', () => {
    const kinds = (t: string) => scanText('src/a.ts', t).map((f) => f.kind);
    expect(kinds(`cwd: '${MAC_HOME}'`)).toEqual(['home-path']);
    expect(kinds(`cwd: '${LINUX_HOME}'`)).toEqual(['home-path']);
    expect(kinds(`cwd: '${WIN_HOME}'`)).toEqual(['home-path']);
  });

  it('allows placeholder home directories', () => {
    const ok = [
      j('/Us', 'ers/dev/app'),
      j('/Us', 'ers/<name>/app'),
      j('/ho', 'me/dev/shop'),
      j('/ho', 'me/runner/work'),
      j('C:\\Us', 'ers\\Dev\\x'),
      j('C:/Us', 'ers/you/x'),
      j('/Us', 'ers/Shared/x'),
    ];
    for (const text of ok) expect(scanText('src/a.ts', text), text).toEqual([]);
  });

  it('flags email addresses but not example, local or noreply ones', () => {
    expect(scanText('README.md', `ping ${EMAIL}`).map((f) => f.kind)).toEqual(['email']);
    const ok = [
      j('you', '@', 'example.com'),
      j('admin:pw', '@', 'db.local:5432'),
      j('noreply', '@', 'anthropic.com'),
      j('123+bot', '@', 'users.noreply.github.com'),
      j('git', '@', 'github.com:org/repo.git'),
      'pnpm add react@18.3.1 @types/node',
    ];
    for (const text of ok) expect(scanText('README.md', text), text).toEqual([]);
  });

  it('flags tokens and private keys outside the test fixtures', () => {
    for (const secret of [GH_TOKEN, ANT_KEY, AWS_KEY, PEM]) {
      expect(scanText('src/config.ts', `const k = '${secret}';`), secret).toHaveLength(1);
      expect(scanText('tests/redact.test.ts', `'${secret}'`), secret).toEqual([]);
    }
  });

  it('reports the line number and a masked excerpt, never the raw value', () => {
    const [f] = scanText('a.md', `one\ntwo ${GH_TOKEN}\n`);
    expect(f).toMatchObject({ file: 'a.md', line: 2, kind: 'token' });
    expect(f?.excerpt).not.toContain(GH_TOKEN);
    expect(f?.excerpt.length).toBeLessThanOrEqual(12);
  });

  it('caps very long lines so the scan stays fast', () => {
    const huge = 'x'.repeat(200_000) + ` ${EMAIL}`;
    expect(scanText('a.txt', huge)).toEqual([]);
  });
});

describe('isScannable', () => {
  it('skips binaries and the lockfile', () => {
    expect(isScannable('docs/logo-512.png')).toBe(false);
    expect(isScannable('web/public/assets/fonts/x.woff2')).toBe(false);
    expect(isScannable('web/public/favicon.ico')).toBe(false);
    expect(isScannable('pnpm-lock.yaml')).toBe(false);
    expect(isScannable('src/shared/events.ts')).toBe(true);
    expect(isScannable('web/public/logo.svg')).toBe(true);
  });
});

const trackedFiles = (): string[] | null => {
  try {
    return execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' })
      .split('\0')
      .filter((f) => f.length > 0);
  } catch {
    return null;
  }
};

describe('repository tree', () => {
  const files = trackedFiles();

  it.skipIf(files === null)('has no personal data or secrets in tracked files', () => {
    const findings = (files ?? [])
      .filter((f) => isScannable(f) && existsSync(join(ROOT, f)))
      .flatMap((f) => scanText(f, readFileSync(join(ROOT, f), 'utf8')))
      .map((f) => `${f.file}:${f.line} ${f.kind} ${f.excerpt}`);
    expect(findings).toEqual([]);
  });

  it('ships the open-source community files', () => {
    const required = [
      'CONTRIBUTING.md',
      'CODE_OF_CONDUCT.md',
      'SECURITY.md',
      '.github/pull_request_template.md',
      '.github/ISSUE_TEMPLATE/bug_report.yml',
      '.github/ISSUE_TEMPLATE/feature_request.yml',
      '.github/ISSUE_TEMPLATE/animation_idea.yml',
      '.github/ISSUE_TEMPLATE/config.yml',
      '.github/workflows/release.yml',
    ];
    expect(required.filter((f) => !existsSync(join(ROOT, f)))).toEqual([]);
  });

  it('only publishes to npm from a pushed version tag', () => {
    const wf = readFileSync(join(ROOT, '.github/workflows/release.yml'), 'utf8');
    const trigger = wf.slice(wf.indexOf('\non:'), wf.indexOf('\npermissions:'));
    expect(trigger).toMatch(/push:\s*\n\s*tags:\s*\n\s*-\s*'v\[0-9\]/);
    expect(trigger).not.toMatch(/branches|pull_request|schedule|workflow_dispatch/);
    expect(wf).toContain('npm publish --provenance');
    expect(wf).toContain('NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}');
    // The tag must match package.json so a stray tag can never publish something else.
    expect(wf).toMatch(/package\.json.*version/);
  });

  it('skips a version that is already on npm instead of failing', () => {
    const wf = readFileSync(join(ROOT, '.github/workflows/release.yml'), 'utf8');
    const check = wf.indexOf('npm view "${NAME}@${VERSION}"');
    expect(check).toBeGreaterThan(-1);
    // Every step after the check, the publish included, is guarded by it.
    const after = wf.slice(check).split('\n      - ').slice(1);
    expect(after.length).toBeGreaterThan(0);
    expect(
      after.filter((step) => !step.includes("steps.published.outputs.skip != 'true'")),
    ).toEqual([]);
  });
});
