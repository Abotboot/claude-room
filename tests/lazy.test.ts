import { describe, expect, it } from 'vitest';
import { StaleBuildError, chunkFailureText, loadChunk } from '../web/src/net/lazy';

describe('loadChunk', () => {
  it('passes the module through when it loads', async () => {
    await expect(loadChunk(async () => ({ value: 1 }))).resolves.toEqual({ value: 1 });
  });

  it('turns a failed load (old file name after an update) into a StaleBuildError', async () => {
    const gone = new TypeError('Failed to fetch dynamically imported module');
    const err = await loadChunk(() => Promise.reject(gone)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StaleBuildError);
    expect((err as StaleBuildError).cause).toBe(gone);
  });
});

describe('chunkFailureText', () => {
  it('asks for a reload when the page is older than the office', () => {
    expect(chunkFailureText(new StaleBuildError(null), 'record', 'Recording could not start')).toBe(
      'Claude Room was updated: reload the page to record',
    );
  });

  it('keeps the usual message for other failures', () => {
    expect(chunkFailureText(new Error('no canvas'), 'record', 'Recording could not start')).toBe(
      'Recording could not start',
    );
  });
});
