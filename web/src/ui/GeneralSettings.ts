const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * The General part of the settings panel. Sound and privacy switches drive the same control
 * bar buttons, so there is one source of truth. The daily budget is in BudgetGuard.
 */
export class GeneralSettings {
  constructor() {
    this.mirror('settings-sound', 'sound-toggle');
    this.mirror('settings-privacy', 'privacy-toggle');
  }

  /** A panel switch that clicks (and follows) a control bar button. */
  private mirror(switchId: string, targetId: string): void {
    const sw = byId<HTMLButtonElement>(switchId);
    const target = document.getElementById(targetId);
    if (!target) {
      sw.closest('.settings-row')?.remove();
      return;
    }
    const sync = () => {
      const on = target.getAttribute('aria-pressed') === 'true';
      sw.setAttribute('aria-pressed', String(on));
      sw.textContent = on ? 'On' : 'Off';
    };
    sw.addEventListener('click', () => target.click());
    new MutationObserver(sync).observe(target, {
      attributes: true,
      attributeFilter: ['aria-pressed'],
    });
    sync();
  }
}
