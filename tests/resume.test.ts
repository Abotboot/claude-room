import { describe, expect, it } from 'vitest';
import { resumeCommand } from '../src/shared/resume';

describe('resumeCommand', () => {
  it('goes to the project and resumes the session', () => {
    expect(resumeCommand('/Users/me/shop-api', 'a1b2c3d4-0000-4000-8000-123456789abc')).toBe(
      "cd '/Users/me/shop-api' && claude --resume a1b2c3d4-0000-4000-8000-123456789abc",
    );
  });

  it('quotes folder names safely for the shell', () => {
    expect(resumeCommand("/w/it's here", 's1')).toBe(`cd '/w/it'\\''s here' && claude --resume s1`);
    expect(resumeCommand('/w/$(rm -rf ~)', 's1')).toBe("cd '/w/$(rm -rf ~)' && claude --resume s1");
  });

  it('refuses odd session ids or a missing folder (never builds a risky command)', () => {
    expect(resumeCommand('/w/x', 'abc; rm -rf ~')).toBeNull();
    expect(resumeCommand('/w/x', '')).toBeNull();
    expect(resumeCommand('', 's1')).toBeNull();
  });
});
