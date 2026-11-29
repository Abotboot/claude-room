/**
 * On-demand code (the recording encoders, the report image painter) ships as separate hashed
 * files. When the office is restarted on a newer build, a page left open still asks for the old
 * file names, which no longer exist. A failed load therefore means "reload the page".
 */

/** The load itself failed: this page is older than the office it talks to. */
export class StaleBuildError extends Error {
  constructor(cause: unknown) {
    super('This page is older than the running Claude Room', { cause });
    this.name = 'StaleBuildError';
  }
}

/** Load an on-demand module; a failure to load it becomes a StaleBuildError. */
export async function loadChunk<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (cause) {
    throw new StaleBuildError(cause);
  }
}

/** What to tell the person: reload for a stale page, else the usual failure text. */
export function chunkFailureText(err: unknown, action: string, fallback: string): string {
  return err instanceof StaleBuildError
    ? `Claude Room was updated: reload the page to ${action}`
    : fallback;
}
