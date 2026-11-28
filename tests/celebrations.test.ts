import { describe, expect, it } from 'vitest';
import {
  COMMAND_RULES,
  MAX_COMMAND_SCAN,
  commandKind,
  courierLabel,
  effectFor,
  splitCommand,
} from '../src/shared/celebrations';

describe('splitCommand', () => {
  it('splits on shell operators and strips env assignments, subshells and time', () => {
    expect(splitCommand('cd web && FOO=1 BAR=x pnpm test | tail -5; (git push)')).toEqual([
      'cd web',
      'pnpm test',
      'tail -5',
      'git push',
    ]);
    expect(splitCommand('time cargo test\nmake')).toEqual(['cargo test', 'make']);
    expect(splitCommand('  ')).toEqual([]);
  });
});

describe('commandKind', () => {
  const cases: Array<[string, string | null]> = [
    ['npm test', 'tests'],
    ['npm run test', 'tests'],
    ['pnpm test -- --run', 'tests'],
    ['pnpm run test:unit', 'tests'],
    ['yarn test', 'tests'],
    ['bun test', 'tests'],
    ['npx vitest run', 'tests'],
    ['vitest', 'tests'],
    ['pnpm exec vitest run tests/a.test.ts', 'tests'],
    ['pnpm vitest', 'tests'],
    ['yarn jest --ci', 'tests'],
    ['jest', 'tests'],
    ['pytest -q', 'tests'],
    ['python -m pytest tests', 'tests'],
    ['python3 -m pytest', 'tests'],
    ['uv run pytest', 'tests'],
    ['poetry run pytest', 'tests'],
    ['go test ./...', 'tests'],
    ['cargo test --all', 'tests'],
    ['git commit -m "fix: x"', 'commit'],
    ['git -C repo commit --amend', 'commit'],
    ['git -c user.name=x commit -m y', 'commit'],
    ['git push', 'push'],
    ['git push -u origin feat/x', 'push'],
    ['npm run build', 'build'],
    ['pnpm build', 'build'],
    ['yarn build', 'build'],
    ['bun run build', 'build'],
    ['cargo build --release', 'build'],
    ['go build ./cmd/app', 'build'],
    ['npx vite build', 'build'],
    ['next build', 'build'],
    ['make', 'build'],
    ['make build', 'build'],
    ['./gradlew build', 'build'],
    ['mvn clean package', 'build'],
    ['docker build -t x .', 'build'],
    ['swift build', 'build'],
    ['dotnet build', 'build'],
    // Not celebrations.
    ['echo "npm test"', null],
    ['git log --grep commit', null],
    ['git status', null],
    ['git push --dry-run', null],
    ['git push -n', null],
    ['npm install', null],
    ['ls tests', null],
    ['cat pytest.ini', null],
    ['make clean', null],
    ['npm testing-library', null],
    ['', null],
  ];
  it.each(cases)('%s -> %s', (cmd, kind) => {
    expect(commandKind(cmd)).toBe(kind);
  });

  it('prefers push over commit over tests over build in compound commands', () => {
    expect(commandKind('git commit -m x && git push')).toBe('push');
    expect(commandKind('pnpm test && git commit -m x')).toBe('commit');
    expect(commandKind('pnpm build && pnpm test')).toBe('tests');
  });

  it('finds the command after a cd', () => {
    expect(commandKind('cd /repo && npm test 2>&1 | tail -20')).toBe('tests');
  });

  it('only scans the start of huge commands', () => {
    const huge = `${'x'.repeat(MAX_COMMAND_SCAN)} && npm test`;
    expect(commandKind(huge)).toBeNull();
  });

  it('is one table ordered by priority', () => {
    expect(COMMAND_RULES.map((r) => r.kind)).toEqual(['push', 'commit', 'tests', 'build']);
  });
});

describe('effectFor', () => {
  const bash = (command: unknown) => ({ command });

  it('celebrates passing tests and smokes failing ones', () => {
    expect(effectFor('end', 'Bash', bash('npm test'))).toEqual({ kind: 'tests_pass', label: null });
    expect(effectFor('fail', 'Bash', bash('npm test'))).toEqual({
      kind: 'tests_fail',
      label: null,
    });
  });

  it('pops a bell on commit, a rocket on push and a thumbs-up on build', () => {
    expect(effectFor('end', 'Bash', bash('git commit -m x'))?.kind).toBe('commit');
    expect(effectFor('end', 'Bash', bash('git push'))?.kind).toBe('push');
    expect(effectFor('end', 'Bash', bash('pnpm build'))?.kind).toBe('build_ok');
  });

  it('does nothing before the result is known or when commit, push or build fail', () => {
    expect(effectFor('start', 'Bash', bash('npm test'))).toBeNull();
    expect(effectFor('fail', 'Bash', bash('git commit -m x'))).toBeNull();
    expect(effectFor('fail', 'Bash', bash('git push'))).toBeNull();
    expect(effectFor('fail', 'Bash', bash('pnpm build'))).toBeNull();
  });

  it('ignores other tools and malformed input', () => {
    expect(effectFor('end', 'Edit', bash('npm test'))).toBeNull();
    expect(effectFor('end', 'Bash', bash(42))).toBeNull();
    expect(effectFor('end', 'Bash', null)).toBeNull();
    expect(effectFor('end', 'Bash', 'npm test')).toBeNull();
    expect(effectFor('end', 'Bash', bash('ls'))).toBeNull();
  });

  it('sends a courier when an MCP tool starts', () => {
    expect(effectFor('start', 'mcp__claude_ai_Linear__list_issues', {})).toEqual({
      kind: 'courier',
      label: 'Linear',
    });
    expect(effectFor('end', 'mcp__claude_ai_Linear__list_issues', {})).toBeNull();
    expect(effectFor('fail', 'mcp__slack__post', {})).toBeNull();
  });
});

describe('courierLabel', () => {
  it('uses a short server name', () => {
    expect(courierLabel('mcp__claude_ai_Slack__send_message')).toBe('Slack');
    expect(courierLabel('mcp__plugin_ecc_chrome-devtools__click')).toBe('chrome-devt…');
    expect(courierLabel('mcp__github__create_issue')).toBe('github');
    expect(courierLabel('mcp__')).toBe('MCP');
  });
});
