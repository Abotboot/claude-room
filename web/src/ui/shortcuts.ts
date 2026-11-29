/**
 * The page's keyboard shortcuts: which key does what, and the list the "?" key shows.
 * Pure, so it is unit tested.
 */
import type { KeyInfo } from './viewMode';

export type Shortcut = 'palette' | 'help';

/** Key details plus Shift, which "?" needs on most keyboards. */
export interface ShortcutKey extends KeyInfo {
  readonly shiftKey: boolean;
}

/**
 * Ctrl+K or Cmd+K opens the command palette, "?" the shortcut list. Neither fires while
 * typing in a text field, or on a held-down key.
 */
export function shortcutFor(k: ShortcutKey): Shortcut | null {
  if (k.typing || k.repeat || k.altKey) return null;
  const mod = k.ctrlKey || k.metaKey;
  if (mod && !k.shiftKey && (k.key === 'k' || k.key === 'K')) return 'palette';
  if (!mod && k.key === '?') return 'help';
  return null;
}

/** True on Apple devices, where the palette key is Cmd rather than Ctrl. */
export const isApple = (platform: string): boolean => /Mac|iPhone|iPad|iPod/i.test(platform);

export interface ShortcutRow {
  readonly keys: string;
  readonly what: string;
}

/** The list the "?" key shows, with the keys named the way this computer's keyboard does. */
export function shortcutList(apple: boolean): readonly ShortcutRow[] {
  const mod = apple ? 'Cmd' : 'Ctrl';
  return [
    { keys: `${mod} K`, what: 'Open the command palette' },
    { keys: '↑ ↓, Enter', what: 'In the palette: choose a command and run it' },
    { keys: '?', what: 'Show this list' },
    { keys: 'P', what: 'Turn privacy mode on or off' },
    { keys: 'Esc', what: 'Close the card or window on top, or zoom back out of a desk' },
    { keys: 'Tab, Shift Tab', what: 'Move between buttons and lists' },
    { keys: `${mod} Enter`, what: 'Send a message to an agent from its conversation' },
  ];
}
