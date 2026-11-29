import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { MASK, redactEvent, redactMeta, redactSecrets } from '../src/shared/redact';
import { hooks } from './fixtures/hooks';

// Fake secrets are assembled at runtime so secret scanners don't flag this file.
const j = (...parts: string[]) => parts.join('');
const OPENAI = j('sk-', 'proj-', 'Ab3dEf6hIj9kLm2nOp5qRs8t');
const ANTHROPIC = j('sk-', 'ant-api03-', 'xY7zW1vU4tS0rQ9pO8nM');
const GITHUB = j('gh', 'p_', 'aB1cD2eF3gH4iJ5kL6mN7oP8qR9sT0uV1wX2');
const GITHUB_PAT = j('github_', 'pat_', '11ABCDEFG0123456789_abcdefghijk');
const SLACK = j('xo', 'xb-', '1234567890-0987654321-AbCdEfGhIjKl');
const AWS = j('AK', 'IA', 'IOSFODNN7EXAMPLE');
const JWT = j(
  'eyJ',
  'hbGciOiJIUzI1NiJ9',
  '.',
  'eyJzdWIiOiIxMjM0In0',
  '.',
  'dBjftJeZ4CVPmB92K27uhbUJU1p1r_wW1gFWFOEjXk',
);
const HEX = 'a3f9c2e17b4d08f6e5a1c9b3d7f20e4c';
const B64 = 'Q2xhdWRlUm9vbVNlY3JldFZhbHVlMTIzNDU2Nzg5MEFC';

describe('redactSecrets', () => {
  it.each([
    ['OpenAI-style key', `export KEY=${OPENAI}`],
    ['Anthropic key', `curl -H x-api-key:${ANTHROPIC}`],
    ['GitHub token', `git clone https://${GITHUB}@github.com/a/b`],
    ['GitHub fine-grained PAT', `gh auth login --with-token ${GITHUB_PAT}`],
    ['Slack token', `post ${SLACK}`],
    ['AWS access key id', `aws configure set id ${AWS}`],
    ['JWT', `token ${JWT}`],
    ['long hex', `decrypt ${HEX}`],
    ['long base64', `echo ${B64} | base64 -d`],
  ])('hides %s', (_name, text) => {
    const out = redactSecrets(text);
    expect(out).toContain(MASK);
    for (const secret of [OPENAI, ANTHROPIC, GITHUB, GITHUB_PAT, SLACK, AWS, JWT, HEX, B64])
      expect(out).not.toContain(secret);
  });

  it('hides Bearer and Basic auth values but keeps the scheme', () => {
    expect(redactSecrets('curl -H "Authorization: Bearer abc.def-123_XYZ"')).toBe(
      `curl -H "Authorization: Bearer ${MASK}"`,
    );
    expect(redactSecrets('Authorization: basic dXNlcjpwYXNz')).toBe(`Authorization: basic ${MASK}`);
  });

  it('hides passwords in URLs but keeps user and host', () => {
    expect(redactSecrets('psql postgres://admin:hunter2@db.local:5432/app')).toBe(
      `psql postgres://admin:${MASK}@db.local:5432/app`,
    );
  });

  it('hides values of secret-looking env assignments', () => {
    expect(redactSecrets('DATABASE_PASSWORD=hunter2 npm start')).toBe(
      `DATABASE_PASSWORD=${MASK} npm start`,
    );
    expect(redactSecrets('export API_KEY="my secret value"')).toBe(`export API_KEY=${MASK}`);
    expect(redactSecrets("GITHUB_TOKEN='abc' gh pr list")).toBe(`GITHUB_TOKEN=${MASK} gh pr list`);
    expect(redactSecrets('client_secret: s3cr3t')).toBe(`client_secret: ${MASK}`);
    expect(redactSecrets('mysql --password=hunter2 db')).toBe(`mysql --password=${MASK} db`);
  });

  it('hides private key blocks', () => {
    const pem = '-----BEGIN RSA PRIVATE KEY-----\nMIIE\n-----END RSA PRIVATE KEY-----';
    expect(redactSecrets(`write ${pem}`)).toBe(`write ${MASK}`);
  });

  it.each([
    'Editing auth.service.ts',
    'Reading .env',
    '$ cat .env.local',
    '$ npm test -- --run src/components/really/long/path/to/some/file.test.ts',
    'Searching: useEffectCleanupHandlerForComponents',
    '$ git log --oneline -5',
    'Can I run: $ npm install left-pad?',
    'Reading docs.anthropic.com',
    'tokens are counted per request',
    'PORT=4777 node dist/cli.js',
  ])('leaves normal text alone: %s', (text) => {
    expect(redactSecrets(text)).toBe(text);
  });

  it('is idempotent', () => {
    const once = redactSecrets(`API_KEY=${OPENAI} Bearer ${GITHUB}`);
    expect(redactSecrets(once)).toBe(once);
  });

  it('handles empty input', () => {
    expect(redactSecrets('')).toBe('');
  });
});

describe('redactEvent', () => {
  const ev = (payload: unknown): RoomEvent => toRoomEvent(payload, 1)!;

  it('redacts note recipients, which come straight from tool input', () => {
    const e = { ...ev(hooks.sendMessage), recipient: `TOKEN=${OPENAI}` };
    expect(redactEvent(e).recipient).not.toContain(OPENAI);
    expect(redactEvent(ev(hooks.sendMessage)).recipient).toBe('researcher');
  });

  it('redacts labels and messages and returns a new object', () => {
    const e = ev(hooks.sessionStart);
    const dirty: RoomEvent = {
      ...e,
      activity: { kind: 'terminal', label: `TOKEN=${OPENAI}`, tool: 'Bash' },
      message: `Can I run: curl -H "Bearer ${GITHUB}"?`,
      agentType: 'helper',
    };
    const clean = redactEvent(dirty);
    expect(clean).not.toBe(dirty);
    expect(clean.activity).toEqual({ kind: 'terminal', label: `TOKEN=${MASK}`, tool: 'Bash' });
    expect(clean.message).toBe(`Can I run: curl -H "Bearer ${MASK}"?`);
    expect(dirty.activity?.label).toContain(OPENAI);
  });

  it('keeps clean events unchanged', () => {
    const e = ev(hooks.editStart);
    expect(redactEvent(e)).toEqual(e);
    const noActivity = ev(hooks.prompt);
    expect(redactEvent(noActivity)).toEqual(noActivity);
  });

  it('applies before truncation so secrets are not half-leaked in labels', () => {
    const e = ev({
      ...hooks.bashStart,
      tool_input: { command: `curl -H "Authorization: Bearer ${GITHUB}" https://api.x.io` },
    });
    expect(e.activity?.label).not.toMatch(/aB1cD/);
    expect(e.activity?.label).toContain(MASK);
  });

  it('redacts permission questions built from tool input', () => {
    const e = ev({
      ...hooks.sessionStart,
      hook_event_name: 'PermissionRequest',
      tool_name: 'Bash',
      tool_input: { command: `OPENAI_API_KEY=${OPENAI} node a.js` },
    });
    expect(e.message).toContain(MASK);
    expect(e.message).not.toMatch(/Ab3dEf/);
  });
});

describe('redactMeta', () => {
  it('masks secrets in transcript todo text without mutating the input', () => {
    const meta = {
      model: 'claude-opus',
      usage: null,
      todos: [
        { content: `rotate ${GITHUB}`, status: 'pending' as const },
        { content: 'write tests', status: 'completed' as const },
      ],
    };
    const out = redactMeta(meta);
    expect(out.todos?.[0]?.content).toBe(`rotate ${MASK}`);
    expect(out.todos?.[1]?.content).toBe('write tests');
    expect(out.model).toBe('claude-opus');
    expect(meta.todos[0]?.content).toContain(GITHUB);
  });
});

describe('redactMeta and the thought', () => {
  it('masks secrets in the latest thought too', () => {
    const out = redactMeta({ model: null, usage: null, todos: null, thought: `use ${GITHUB}` });
    expect(out.thought).toBe(`use ${MASK}`);
    expect(redactMeta({ model: null, usage: null, todos: null }).thought).toBeUndefined();
  });
});

describe('redactMeta with no transcript list yet', () => {
  it('keeps null todos as null', () => {
    expect(redactMeta({ model: null, usage: null, todos: null }).todos).toBeNull();
  });
});
