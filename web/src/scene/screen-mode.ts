/** What a desk monitor shows. Pure. */
export type MonitorMode = 'off' | 'away' | 'idle' | 'code';

/**
 * Off with no owner, a screensaver while the owner is away (coffee, boss queue, errands), code
 * only while they sit there typing, idle while they sit and think.
 */
export function screenMode(hasOwner: boolean, atDesk: boolean, typing: boolean): MonitorMode {
  if (!hasOwner) return 'off';
  if (!atDesk) return 'away';
  return typing ? 'code' : 'idle';
}
