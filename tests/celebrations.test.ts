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
    ['npm install', 'install'],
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
    expect(COMMAND_RULES.map((r) => r.kind)).toEqual([
      'push',
      'merge',
      'commit',
      'tests',
      'build',
      'install',
      'pull',
    ]);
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

describe('package installs and pulls bring a courier', () => {
  const end = (command: string) => effectFor('end', 'Bash', { command });

  it.each([
    ['npm install', 'npm'],
    ['pnpm add zod', 'pnpm'],
    ['yarn', 'yarn'],
    ['npm ci', 'npm'],
    ['bun i', 'bun'],
    ['pip install requests', 'pip'],
    ['python3 -m pip install -r requirements.txt', 'pip'],
    ['uv add httpx', 'uv'],
    ['poetry install', 'poetry'],
    ['cargo add serde', 'cargo'],
    ['go get ./...', 'go'],
    ['bundle install', 'bundle'],
    ['git pull', 'git'],
    ['git pull --rebase origin main', 'git'],
    ['cd app && pnpm install', 'pnpm'],
  ])('%s → courier labelled %s', (command, label) => {
    expect(end(command)).toEqual({ kind: 'courier', label });
  });

  it('only when the command finished well, never on start or failure', () => {
    expect(effectFor('start', 'Bash', { command: 'npm install' })).toBeNull();
    expect(effectFor('fail', 'Bash', { command: 'npm install' })).toBeNull();
  });

  it('tests still win over an install in the same line', () => {
    expect(end('npm install && npm test')).toEqual({ kind: 'tests_pass', label: null });
  });

  it('is not fooled by look-alikes', () => {
    expect(end('npm run install-hooks')).toBeNull();
    expect(end('echo npm install')).toBeNull();
    expect(end('git pull-request')).toBeNull();
    expect(commandKind('git pull')).toBe('pull');
    expect(commandKind('pnpm add -D vitest')).toBe('install');
  });
});

describe('merge party', () => {
  const end = (command: string) => effectFor('end', 'Bash', { command });
  it.each([
    ['gh pr merge 42 --squash', 'pr'],
    ['git merge feature/login', 'git'],
    ['cd app && gh pr merge', 'pr'],
  ])('%s throws an office party', (command, label) => {
    expect(end(command)).toEqual({ kind: 'party', label });
  });

  it('not for an aborted merge, a failed one, or look-alikes', () => {
    expect(end('git merge --abort')).toBeNull();
    expect(effectFor('fail', 'Bash', { command: 'git merge x' })).toBeNull();
    expect(end('git mergetool')).toBeNull();
    expect(commandKind('gh pr merge 1')).toBe('merge');
  });
});
