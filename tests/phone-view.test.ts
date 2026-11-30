import { describe, expect, it } from 'vitest';
import { isLoopbackHostname, phoneView } from '../web/src/ui/phone';

describe('phone view', () => {
  it('knows the loopback host names', () => {
    for (const h of ['localhost', '127.0.0.1', '127.1.2.3', '[::1]', '::1', 'LOCALHOST'])
      expect(isLoopbackHostname(h)).toBe(true);
    for (const h of ['192.168.1.5', '10.0.0.2', 'my-mac.local', ''])
      expect(isLoopbackHostname(h)).toBe(false);
  });

  it('is off on this computer by default', () => {
    expect(phoneView('localhost', '')).toEqual({ phone: false, forcePrivacy: false });
  });

  it('forces the phone layout and privacy for anyone on the Wi-Fi', () => {
    expect(phoneView('192.168.1.5', '')).toEqual({ phone: true, forcePrivacy: true });
    expect(phoneView('192.168.1.5', '?phone=0')).toEqual({ phone: true, forcePrivacy: true });
  });

  it('lets this computer preview the phone layout with ?phone', () => {
    expect(phoneView('127.0.0.1', '?phone=1')).toEqual({ phone: true, forcePrivacy: true });
    expect(phoneView('127.0.0.1', '?phone=off')).toEqual({ phone: false, forcePrivacy: false });
  });

  it('gives the made-up demo the full page on any host (the GitHub Pages demo)', () => {
    const off = { phone: false, forcePrivacy: false };
    expect(phoneView('harpreetkbadhan.github.io', '?demo')).toEqual(off);
    expect(phoneView('192.168.1.5', '?demo')).toEqual(off);
    expect(phoneView('harpreetkbadhan.github.io', '?demo&phone=1')).toEqual({
      phone: true,
      forcePrivacy: true,
    });
    // Without ?demo the real office off this machine stays phone-only and private.
    expect(phoneView('harpreetkbadhan.github.io', '')).toEqual({ phone: true, forcePrivacy: true });
  });
});
