/**
 * Phone view (claude-room --lan): a page opened from another device on the Wi-Fi gets the
 * mobile layout and privacy that cannot be turned off. The server redacts the feed for
 * phones too; this is the matching UI. ?phone=1 previews the layout on this computer.
 */
export interface PhoneView {
  readonly phone: boolean;
  readonly forcePrivacy: boolean;
}

const LOOPBACK = /^(localhost|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|\[::1\]|::1)$/i;
const OFF = new Set(['0', 'false', 'no', 'off']);

export const isLoopbackHostname = (hostname: string): boolean => LOOPBACK.test(hostname);

export function phoneView(hostname: string, search: string): PhoneView {
  const params = new URLSearchParams(search);
  // Off this machine the real office is phone-only and private. The demo's office is made up
  // and asks no server, so a hosted demo (GitHub Pages) gets the full page.
  if (!isLoopbackHostname(hostname) && !params.has('demo'))
    return { phone: true, forcePrivacy: true };
  const v = params.get('phone');
  const on = v !== null && !OFF.has(v.toLowerCase());
  return { phone: on, forcePrivacy: on };
}
