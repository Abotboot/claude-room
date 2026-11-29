import { describe, expect, it } from 'vitest';
import { parseTranscriptLine } from '../src/shared/transcript';
import { applyTranscriptLine, emptyTranscript, metaOf } from '../src/shared/transcript-meta';
import { applyMeta, createRoom, reduce } from '../src/shared/reducer';
import { privateState } from '../src/shared/privacy';
import { toRoomEvent } from '../src/shared/events';
import { assistantLine } from './fixtures/transcript';
import { hooks } from './fixtures/hooks';

const feed = (lines: string[]) =>
  lines.reduce((acc, l) => applyTranscriptLine(acc, parseTranscriptLine(l)), emptyTranscript());

describe('thought from the transcript', () => {
  it('keeps the latest text the agent wrote, on one line', () => {
    const acc = feed([
      assistantLine({ id: 'a', content: [{ type: 'text', text: 'Reading the auth code first.' }] }),
      assistantLine({
        id: 'b',
        content: [{ type: 'text', text: 'The test fails because\nthe expiry is in seconds.' }],
      }),
    ]);
    expect(metaOf(acc).thought).toBe('The test fails because the expiry is in seconds.');
  });

  it('a tool-only message keeps the previous thought', () => {
    const acc = feed([
      assistantLine({ id: 'a', content: [{ type: 'text', text: 'Let me run the tests.' }] }),
      assistantLine({
        id: 'b',
        content: [{ type: 'tool_use', name: 'Bash', input: { command: 'npm test' } }],
      }),
    ]);
    expect(metaOf(acc).thought).toBe('Let me run the tests.');
  });

  it('masks secrets and keeps it short', () => {
    const acc = feed([
      assistantLine({
        content: [
          { type: 'text', text: `Using token ghp_${'a'.repeat(36)} now. ${'x'.repeat(400)}` },
        ],
      }),
    ]);
    const t = metaOf(acc).thought ?? '';
    expect(t).not.toContain('ghp_aaaa');
    expect(t.length).toBeLessThanOrEqual(140);
  });

  it('reaches the agent, and privacy mode hides it', () => {
    const room = reduce(createRoom(), toRoomEvent(hooks.sessionStart, 1_000) as never);
    const acc = feed([
      assistantLine({ content: [{ type: 'text', text: 'Checking the cart totals.' }] }),
    ]);
    const s = applyMeta(room, 'sess-1', metaOf(acc));
    expect(s.agents['sess-1']?.thought).toBe('Checking the cart totals.');
    expect(privateState(s).agents['sess-1']?.thought).toBeNull();
  });
});
