import { describe, expect, it } from 'vitest';
import { SECURITY_HEADERS } from '../src/server/http';

const csp = Object.fromEntries(SECURITY_HEADERS)['content-security-policy'] ?? '';
const directive = (name: string) =>
  csp
    .split(';')
    .map((d) => d.trim())
    .find((d) => d.startsWith(`${name} `)) ?? '';

describe('content security policy', () => {
  it('runs only our own scripts: no inline, no eval, no other origins', () => {
    expect(directive('script-src')).toBe("script-src 'self'");
  });

  it('never posts or connects anywhere else, and is never framed', () => {
    expect(directive('connect-src')).toBe("connect-src 'self'");
    expect(directive('form-action')).toBe("form-action 'none'");
    expect(directive('frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(directive('object-src')).toBe("object-src 'none'");
    expect(directive('base-uri')).toBe("base-uri 'none'");
  });
});
