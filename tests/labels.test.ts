import { describe, expect, it } from 'vitest';
import { describeTool, truncate } from '../src/shared/labels';

describe('truncate', () => {
  it('keeps short text', () => expect(truncate('hello', 10)).toBe('hello'));
  it('cuts long text with an ellipsis', () => expect(truncate('abcdefghijkl', 6)).toBe('abcde…'));
  it('collapses whitespace', () => expect(truncate('a\n  b', 10)).toBe('a b'));
});

describe('describeTool', () => {
  const cases: Array<[string, Record<string, unknown>, string, string]> = [
    ['Edit', { file_path: '/x/src/auth.ts' }, 'typing', 'Editing auth.ts'],
    ['MultiEdit', { file_path: 'C:\\x\\app.ts' }, 'typing', 'Editing app.ts'],
    ['Write', { file_path: '/x/new.md' }, 'typing', 'Writing new.md'],
    ['NotebookEdit', { notebook_path: '/x/n.ipynb' }, 'typing', 'Editing n.ipynb'],
    ['Read', { file_path: '/x/README.md' }, 'reading', 'Reading README.md'],
    ['Grep', { pattern: 'jwtRefresh' }, 'searching', 'Searching: jwtRefresh'],
    ['Glob', { pattern: '**/*.ts' }, 'searching', 'Finding files: **/*.ts'],
    ['Bash', { command: 'npm test', description: 'Run tests' }, 'terminal', 'Run tests'],
    ['Bash', { command: 'git status' }, 'terminal', '$ git status'],
    ['WebSearch', { query: 'pixi v8 docs' }, 'browsing', 'Searching web: pixi v8 docs'],
    ['WebFetch', { url: 'https://docs.example.com/a/b' }, 'browsing', 'Reading docs.example.com'],
    ['Task', { description: 'Review auth' }, 'delegating', 'Delegating: Review auth'],
    ['Agent', { prompt: 'x' }, 'delegating', 'Delegating work'],
    ['TodoWrite', {}, 'planning', 'Updating todo list'],
    ['TaskCreate', { subject: 'x' }, 'planning', 'Adding a task'],
    ['TaskUpdate', { taskId: '1' }, 'planning', 'Updating a task'],
    ['EnterPlanMode', {}, 'planning', 'Drawing up a plan'],
    ['ExitPlanMode', { plan: 'x' }, 'planning', 'Presenting the plan'],
    ['SendMessage', { recipient: 'researcher' }, 'delegating', 'Note to researcher'],
    ['SendMessage', { to: 'tester' }, 'delegating', 'Note to tester'],
    ['SendMessage', { type: 'broadcast' }, 'delegating', 'Note to the team'],
    ['mcp__claude_ai_Linear__save_issue', {}, 'mcp', 'Linear: save issue'],
    ['mcp__github__create_pr', {}, 'mcp', 'github: create pr'],
    [
      'mcp__plugin_ecc_chrome-devtools__take_screenshot',
      {},
      'mcp',
      'chrome-devtools: take screenshot',
    ],
    ['mcp__plugin_engineering_linear__authenticate', {}, 'mcp', 'linear: authenticate'],
    ['SomethingNew', {}, 'other', 'Using SomethingNew'],
  ];
  it.each(cases)('%s → %s', (tool, input, kind, label) => {
    expect(describeTool(tool, input)).toEqual({ kind, label, tool });
  });

  it('survives junk input', () => {
    expect(describeTool('Edit', null).label).toBe('Editing a file');
    expect(describeTool('WebFetch', { url: 'not a url' }).label).toBe('Reading a web page');
  });

  it('limits labels to 40 characters', () => {
    const long = describeTool('Bash', { command: 'x'.repeat(200) });
    expect(long.label.length).toBeLessThanOrEqual(40);
  });
});
