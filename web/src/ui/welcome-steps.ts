/**
 * The short welcome shown once, on the first visit to the office: what this is, what to click,
 * where the settings are and privacy mode. Pure, so it is easy to test; Welcome.ts draws it.
 */

export const WELCOMED_KEY = 'claude-room.welcomed';

export interface WelcomeStep {
  readonly title: string;
  readonly text: string;
  /** The id of a bottom-bar button to point at while this step shows. */
  readonly highlight: string | null;
}

export const WELCOME_STEPS: readonly WelcomeStep[] = [
  {
    title: 'Welcome to Claude Room',
    text:
      'This office is live. Each Claude Code session is a worker here, moved by its real ' +
      'hook events. When one needs your OK, it walks to the BOSS desk and waits in line.',
    highlight: null,
  },
  {
    title: 'Click around',
    text:
      'Click an agent to see the code on its screen, a desk to zoom in, and any item (the ' +
      'clock, the whiteboard, the coffee machine) for its card. Items lists them all.',
    highlight: 'items-toggle',
  },
  {
    title: 'Settings',
    text:
      'The gear holds the look of the office, sound, privacy, and which extras are on ' +
      '(with the command that changes each one).',
    highlight: 'settings-toggle',
  },
  {
    title: 'Privacy mode',
    text:
      'Sharing your screen? Press P or the Privacy button to hide file names, commands and ' +
      'questions. Press it again to show them.',
    highlight: 'privacy-toggle',
  },
];

export interface WelcomeContext {
  readonly overlay: boolean;
  readonly kiosk: boolean;
  readonly phone: boolean;
  readonly demo: boolean;
  /** The stored flag: set once the welcome was finished or skipped. */
  readonly seen: string | null;
}

/** Once per browser, and only on the full office on this computer. */
export const shouldWelcome = (c: WelcomeContext): boolean =>
  !c.overlay && !c.kiosk && !c.phone && !c.demo && c.seen !== '1';

/** The step after pressing Next (or Back), or null when the welcome is done. */
export function stepAfter(
  index: number,
  move: 1 | -1,
  total = WELCOME_STEPS.length,
): number | null {
  const next = index + move;
  if (next >= total) return null;
  return Math.max(0, next);
}

/** What an Esc key press was aimed at, for escapeClosesWelcome. */
export interface EscapeAim {
  readonly key: string;
  /** Focus was inside the welcome card. */
  readonly inCard: boolean;
  /** Focus was on the page itself (nothing focused), e.g. after clicking the office. */
  readonly onPage: boolean;
  /** Another dialog (settings, an item card, the monitor…) was showing when Esc was pressed. */
  readonly otherDialogOpen: boolean;
}

/**
 * Esc closes the welcome only when aimed at it: from inside the card, or from the bare page
 * while no other dialog is showing. Esc that closes settings or another card leaves it alone.
 */
export const escapeClosesWelcome = (a: EscapeAim): boolean =>
  a.key === 'Escape' && (a.inCard || (a.onPage && !a.otherDialogOpen));
