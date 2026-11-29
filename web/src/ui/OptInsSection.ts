import { optInRows, parseOptIns, type OptIns, type OptInRow } from '../../../src/shared/opt-ins';

/** Where the status comes from: the live office, or nowhere (the demo has no office). */
export type OptInsSource = 'live' | 'demo';

const DEMO_NOTE = 'The demo has no office to ask. Each one is turned on from the terminal:';
const FAILED_NOTE = 'Could not ask the office. Run npx claude-room doctor to check each one.';
const LIVE_NOTE = 'Turned on or off from the terminal (it asks first and makes a backup):';
const BACKGROUND_NOTE = 'Running in the background.';

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text = '',
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};

function rowFor(row: OptInRow): HTMLElement {
  const item = el('li', 'optin');
  item.dataset.optin = row.key;
  const head = el('div', 'optin-head');
  const state = row.on === null ? 'Unknown' : row.on ? 'On' : 'Off';
  const badge = el('span', 'optin-state', state);
  badge.dataset.on = String(row.on);
  head.append(el('span', 'optin-name', row.name), badge);
  const command = el('code', 'optin-cmd', row.command);
  item.append(head, command, el('p', 'settings-hint', row.after));
  return item;
}

/** Asks the office which opt-ins are on; null when it cannot tell. */
async function fetchOptIns(): Promise<OptIns | null> {
  try {
    const res = await fetch('/api/opt-ins', { headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    return parseOptIns(await res.json());
  } catch {
    return null;
  }
}

/**
 * The Opt-ins part of the settings panel: approve, messages, GitHub and autostart, each On or
 * Off with the command that changes it. Read-only by design: the page can never turn one on.
 */
export class OptInsSection {
  constructor(
    private readonly box: HTMLElement,
    private readonly source: OptInsSource,
  ) {
    this.draw(null, source === 'demo' ? DEMO_NOTE : LIVE_NOTE);
  }

  /** Called when the settings panel opens, so a newly installed hook shows up. */
  async refresh(): Promise<void> {
    if (this.source === 'demo') return;
    const status = await fetchOptIns();
    this.draw(status, status ? LIVE_NOTE : FAILED_NOTE);
  }

  private draw(status: OptIns | null, note: string): void {
    const list = el('ul', 'optins');
    list.append(...optInRows(status).map(rowFor));
    const head = el('p', 'settings-hint', note);
    if (status?.background !== true) return this.box.replaceChildren(head, list);
    // Started by the hook or at login: say so, since no terminal shows it.
    const background = el('p', 'settings-hint optins-background', BACKGROUND_NOTE);
    this.box.replaceChildren(background, head, list);
  }
}
