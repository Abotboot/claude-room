import type { NetworkInterfaceInfo } from 'node:os';
import { describe, expect, it } from 'vitest';
import { lanBanner, listenHost, phoneUrl, pickLanAddress } from '../src/cli/lan';

const v4 = (address: string, internal = false): NetworkInterfaceInfo =>
  ({
    address,
    netmask: '255.255.255.0',
    family: 'IPv4',
    mac: '00:00:00:00:00:00',
    internal,
    cidr: `${address}/24`,
  }) as NetworkInterfaceInfo;

const v6 = (address: string): NetworkInterfaceInfo =>
  ({
    address,
    netmask: 'ffff:ffff:ffff:ffff::',
    family: 'IPv6',
    mac: '00:00:00:00:00:00',
    internal: false,
    cidr: `${address}/64`,
    scopeid: 0,
  }) as NetworkInterfaceInfo;

describe('listen host', () => {
  it('stays on 127.0.0.1 unless --lan is given', () => {
    expect(listenHost(false)).toBe('127.0.0.1');
    expect(listenHost(true)).toBe('0.0.0.0');
  });
});

describe('pickLanAddress', () => {
  it('prefers a private IPv4 address on a real interface', () => {
    expect(
      pickLanAddress({
        lo0: [v4('127.0.0.1', true)],
        utun0: [v6('fe80::1')],
        bridge: [v4('100.64.0.2')],
        en0: [v6('fe80::2'), v4('192.168.1.23')],
      }),
    ).toBe('192.168.1.23');
  });

  it('accepts 10.x and 172.16-31.x networks', () => {
    expect(pickLanAddress({ en0: [v4('10.0.0.7')] })).toBe('10.0.0.7');
    expect(pickLanAddress({ en0: [v4('172.20.1.2')] })).toBe('172.20.1.2');
  });

  it('falls back to any external IPv4, then null', () => {
    expect(pickLanAddress({ en0: [v4('100.64.0.2')] })).toBe('100.64.0.2');
    expect(pickLanAddress({ lo0: [v4('127.0.0.1', true)], x: undefined })).toBeNull();
  });
});

describe('phone link', () => {
  it('points at the login path with the token', () => {
    expect(phoneUrl('192.168.1.23', 4777, 'abc_-123')).toBe(
      'http://192.168.1.23:4777/lan?token=abc_-123',
    );
  });

  it('prints the link, a scannable code and the privacy rules', () => {
    const url = phoneUrl('192.168.1.23', 4777, 'abcdefghijklmnopqrstuv');
    const out = lanBanner(url, { ansi: false }).join('\n');
    expect(out).toContain(url);
    expect(out).toMatch(/[▀▄█]/);
    expect(out).toMatch(/once/i);
    expect(out).toMatch(/privacy/i);
  });

  it('explains when no Wi-Fi address was found', () => {
    expect(lanBanner(null, { ansi: false }).join('\n')).toMatch(/no Wi-Fi/i);
  });
});
