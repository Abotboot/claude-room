import type { NetworkInterfaceInfo } from 'node:os';
import { LOGIN_PATH } from '../server/lan-gate';
import { encodeQr } from './qr';
import { renderQr } from './qr-render';

/** 127.0.0.1 keeps the office on this computer; --lan opens it to the local network. */
export const listenHost = (lan: boolean): string => (lan ? '0.0.0.0' : '127.0.0.1');

const PRIVATE_V4 = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

type Interfaces = NodeJS.Dict<NetworkInterfaceInfo[]>;

/** The address a phone on the same Wi-Fi can reach: a private IPv4 first, then any external IPv4. */
export function pickLanAddress(ifaces: Interfaces): string | null {
  const candidates = Object.values(ifaces)
    .flatMap((list) => list ?? [])
    .filter((i) => i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
  return candidates.find((a) => PRIVATE_V4.test(a)) ?? candidates[0] ?? null;
}

export const phoneUrl = (ip: string, port: number, token: string): string =>
  `http://${ip}:${port}${LOGIN_PATH}?token=${encodeURIComponent(token)}`;

/** Terminal lines for --lan: the one-time link, its QR code and what a phone may see. */
export function lanBanner(url: string | null, opts: { ansi: boolean }): string[] {
  if (!url) {
    return [
      '  Phone view: no Wi-Fi address found on this computer.',
      '  Connect to a network and restart with --lan.',
    ];
  }
  return [
    '  Phone view (same Wi-Fi): scan this code or open the link on your phone.',
    `  ${url}`,
    '',
    ...renderQr(encodeQr(url), { quiet: 4, ansi: opts.ansi }).map((l) => `  ${l}`),
    '',
    '  The link works once. Phones are read-only and always in privacy mode.',
    '  Anyone on this network can reach the port; only the phone that used the link gets in.',
  ];
}
