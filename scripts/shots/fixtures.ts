/**
 * Made-up but realistic data for the README screenshots: a few agents in two projects, one
 * transcript with a formatted reply, and a fake GitHub. Nothing here talks to the network.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { GithubData } from '../../src/server/github/collect';

export const SHOP = '/work/shop-api';
export const WEB = '/work/web-store';
export const TALKER = 'shots-talk';

export interface Agent {
  readonly session: string;
  readonly cwd: string;
  readonly prompt: string;
  /** The hook events this agent sends after SessionStart and UserPromptSubmit. */
  readonly steps: readonly object[];
}

const pre = (tool_name: string, tool_input: object) => ({
  hook_event_name: 'PreToolUse',
  tool_name,
  tool_input,
});

const TODOS = [
  { content: 'Read the cart service', status: 'completed', activeForm: 'Reading' },
  { content: 'Round totals to cents', status: 'in_progress', activeForm: 'Rounding' },
  { content: 'Add tests for discounts', status: 'pending', activeForm: 'Adding tests' },
  { content: 'Update the changelog', status: 'pending', activeForm: 'Updating' },
];

export const AGENTS: readonly Agent[] = [
  {
    session: TALKER,
    cwd: SHOP,
    prompt: 'Cart totals are off by a cent sometimes. Find out why and fix it.',
    steps: [
      pre('TodoWrite', { todos: TODOS }),
      pre('Edit', {
        file_path: `${SHOP}/src/cart/totals.ts`,
        old_string: 'return sum * (1 - discount);',
        new_string: 'return roundCents(sum * (1 - discount));',
      }),
    ],
  },
  {
    session: 'shots-tests',
    cwd: SHOP,
    prompt: 'Run the test suite and tell me what fails.',
    steps: [pre('Bash', { command: 'pnpm vitest run src/cart' })],
  },
  {
    session: 'shots-docs',
    cwd: WEB,
    prompt: 'Look up how the new image component handles lazy loading.',
    steps: [pre('WebSearch', { query: 'image component lazy loading priority hint' })],
  },
  {
    session: 'shots-ask',
    cwd: WEB,
    prompt: 'Upgrade the router and fix what breaks.',
    steps: [
      pre('Read', { file_path: `${WEB}/package.json` }),
      {
        hook_event_name: 'PermissionRequest',
        tool_name: 'Bash',
        tool_input: { command: 'pnpm add router@latest' },
      },
    ],
  },
];

const at = (s: number) => new Date(Date.now() - 300_000 + s * 1000).toISOString();
const line = (o: object) => `${JSON.stringify(o)}\n`;
const USAGE = {
  input_tokens: 2_400,
  output_tokens: 1_150,
  cache_read_input_tokens: 38_000,
  cache_creation_input_tokens: 6_200,
};

const REPLY = [
  '## Why totals drift',
  'The discount is applied to the **raw float sum**, so `19.99 * 3 * 0.9` ends in `.973`',
  'and the receipt rounds it differently from the API.',
  '',
  '- Round once, at the end, with `roundCents()`',
  '- Keep prices in cents inside the service',
  '- Add a test for three items with a 10% discount',
].join('\n');

const assistant = (s: number, content: object[]) =>
  line({
    type: 'assistant',
    timestamp: at(s),
    message: { role: 'assistant', model: 'claude-opus-5-5', usage: USAGE, content },
  });

const result = (s: number, id: string, content: string, isError = false) =>
  line({
    type: 'user',
    timestamp: at(s),
    message: {
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: id, is_error: isError, content }],
    },
  });

function transcriptBody(prompt: string): string {
  return (
    line({ type: 'user', timestamp: at(1), message: { role: 'user', content: prompt } }) +
    assistant(4, [
      { type: 'text', text: 'Let me look at how the cart adds things up.' },
      {
        type: 'tool_use',
        id: 't1',
        name: 'Read',
        input: { file_path: `${SHOP}/src/cart/totals.ts` },
      },
    ]) +
    result(5, 't1', 'export function total(items, discount) { ... }') +
    assistant(9, [
      { type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'pnpm vitest run src/cart' } },
    ]) +
    result(
      20,
      't2',
      'FAIL src/cart/totals.test.ts > three items with 10% off\nExpected 53.97, got 53.98',
      true,
    ) +
    assistant(24, [
      { type: 'text', text: REPLY },
      { type: 'tool_use', id: 't3', name: 'TodoWrite', input: { todos: TODOS } },
    ]) +
    result(25, 't3', 'Todos updated')
  );
}

/** Writes the talking agent's transcript under `projects` and returns its path. */
export function writeTranscript(projects: string): string {
  const dir = join(projects, '-work-shop-api');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${TALKER}.jsonl`);
  writeFileSync(file, transcriptBody(AGENTS[0]?.prompt ?? ''));
  return file;
}

export const GITHUB: GithubData = {
  prs: [
    {
      repo: 'acme/shop-api',
      number: 412,
      title: 'Round cart totals to cents once',
      branch: 'fix/cart-rounding',
      url: 'https://github.com/acme/shop-api/pull/412',
      draft: false,
      mine: true,
      checks: 'pending',
    },
    {
      repo: 'acme/shop-api',
      number: 408,
      title: 'Add discount codes to checkout',
      branch: 'feat/discount-codes',
      url: 'https://github.com/acme/shop-api/pull/408',
      draft: false,
      mine: true,
      checks: 'success',
    },
    {
      repo: 'acme/web-store',
      number: 97,
      title: 'Upgrade the router',
      branch: 'chore/router-upgrade',
      url: 'https://github.com/acme/web-store/pull/97',
      draft: true,
      mine: true,
      checks: 'failure',
    },
  ],
  reviews: [
    {
      repo: 'acme/web-store',
      number: 95,
      title: 'Lazy-load product images',
      author: 'sam-dev',
      url: 'https://github.com/acme/web-store/pull/95',
    },
  ],
  notifications: {
    count: 4,
    more: false,
    latest: [
      {
        title: 'Review requested: Lazy-load product images',
        repo: 'acme/web-store',
        url: 'https://github.com/acme/web-store/pull/95',
      },
      {
        title: 'CI failed on chore/router-upgrade',
        repo: 'acme/web-store',
        url: 'https://github.com/acme/web-store/pull/97',
      },
    ],
  },
  desks: [
    { cwd: SHOP, repo: 'acme/shop-api', branch: 'fix/cart-rounding', pr: 'acme/shop-api#412' },
    { cwd: WEB, repo: 'acme/web-store', branch: 'chore/router-upgrade', pr: 'acme/web-store#97' },
  ],
};
