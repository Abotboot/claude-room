import { statSync } from 'node:fs';
import { expect } from 'vitest';

/** Unix permission bits (0600, 0700) do not exist on Windows; check them everywhere else. */
export const POSIX = process.platform !== 'win32';

export function expectMode(path: string, mode: number): void {
  if (!POSIX) return;
  expect(statSync(path).mode & 0o777).toBe(mode);
}
