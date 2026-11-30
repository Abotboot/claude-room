import {
  HAT_OVERRIDES,
  MAX_NAME_LENGTH,
  emptyConfig,
  knownProjects,
  shirtHex,
  withProjectLook,
  type HatOverride,
  type ProjectLook,
  type RoomConfig,
} from '../../../src/shared/config';
import type { RoomState } from '../../../src/shared/state';
import { SHIRTS } from '../scene/palette';

export type SaveConfig = (config: RoomConfig) => Promise<RoomConfig>;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const HAT_LABEL: Record<HatOverride | 'auto', string> = {
  auto: 'Auto',
  none: 'None',
  crown: 'Crown',
  cap: 'Cap',
  headband: 'Headband',
};

const button = (text: string, attrs: Record<string, string>): HTMLButtonElement => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
  return b;
};

/**
 * The settings panel and its character editor: per-project display name, shirt color and hat override. Changes are
 * saved through `save` (the server in live mode) and come back to every tab over the socket.
 */
export class SettingsPanel {
  /** Called each time the panel opens (the Opt-ins part asks the office again). */
  onOpen: () => void = () => {};
  private config: RoomConfig = emptyConfig();
  private projects: string[] = [];
  private project = '';
  private draft: ProjectLook = {};
  private readonly panel = $<HTMLElement>('settings');
  private readonly gear = $<HTMLButtonElement>('settings-toggle');
  private readonly select = $<HTMLSelectElement>('settings-project');
  private readonly nameInput = $<HTMLInputElement>('settings-name');
  private readonly status = $<HTMLElement>('settings-status');

  constructor(private readonly save: SaveConfig) {
    this.nameInput.maxLength = MAX_NAME_LENGTH;
    this.buildSwatches();
    this.buildHats();
    this.gear.addEventListener('click', () => this.toggle(this.panel.hidden !== false));
    $('settings-close').addEventListener('click', () => this.toggle(false));
    this.panel.addEventListener('keydown', (e) => e.key === 'Escape' && this.toggle(false));
    this.select.addEventListener('change', () => this.pick(this.select.value));
    this.nameInput.addEventListener('input', () => {
      this.draft = { ...this.draft, name: this.nameInput.value };
    });
    $('settings-save').addEventListener('click', () => void this.commit(this.draft));
    $('settings-reset').addEventListener('click', () => void this.commit({}));
    for (const b of this.panel.querySelectorAll<HTMLButtonElement>('[data-section]'))
      b.addEventListener('click', () => this.jump(b.dataset.section ?? ''));
    // The menu bar over the office: each item opens the panel at its section.
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-open-section]'))
      b.addEventListener('click', () => this.openAt(b.dataset.openSection ?? ''));
  }

  /** Opens the panel (if closed) and shows one section. */
  private openAt(sectionId: string): void {
    if (this.panel.hidden) this.toggle(true);
    this.jump(sectionId);
  }

  setConfig(config: RoomConfig): void {
    this.config = config;
    this.refreshProjects();
  }

  setState(state: RoomState): void {
    const agents = Object.values(state.agents);
    const next = knownProjects(agents, this.config);
    if (next.join('\n') === this.projects.join('\n')) return;
    this.projects = next;
    this.refreshProjects();
  }

  private toggle(open: boolean): void {
    this.panel.hidden = !open;
    this.gear.setAttribute('aria-expanded', String(open));
    if (open) {
      this.refreshProjects();
      this.pick(this.project);
      this.panel.scrollTop = 0;
      // The first control, at the top: the character editor is now the last part.
      this.panel.querySelector<HTMLButtonElement>('[data-section]')?.focus();
      this.onOpen();
    } else this.gear.focus();
  }

  /**
   * Scrolls only the panel (scrollIntoView would also shift the page behind it), landing the
   * heading just below the pinned section tabs.
   */
  private jump(sectionId: string): void {
    const heading = document.getElementById(sectionId);
    const tabs = this.panel.querySelector<HTMLElement>('.settings-nav')?.offsetHeight ?? 0;
    if (heading) this.panel.scrollTo({ top: heading.offsetTop - tabs - 8 });
  }

  private refreshProjects(): void {
    this.projects = knownProjects(
      this.projects.map((project) => ({ project })),
      this.config,
    );
    if (!this.projects.includes(this.project)) this.project = this.projects[0] ?? '';
    this.select.replaceChildren(
      ...this.projects.map((p) => {
        const o = document.createElement('option');
        o.value = p;
        o.textContent = p;
        return o;
      }),
    );
    this.select.value = this.project;
    const empty = this.projects.length === 0;
    $('settings-form').hidden = empty;
    $('settings-empty').hidden = !empty;
  }

  /** Loads a project's saved look into the form. */
  private pick(project: string): void {
    this.project = project;
    this.draft = this.config.projects[project] ?? {};
    this.nameInput.value = this.draft.name ?? '';
    this.nameInput.placeholder = project;
    this.status.textContent = '';
    this.renderChoices();
  }

  private renderChoices(): void {
    const shirt = this.draft.shirt ?? 'auto';
    const hat = this.draft.hat ?? 'auto';
    for (const b of this.panel.querySelectorAll<HTMLButtonElement>('[data-shirt]'))
      b.setAttribute('aria-pressed', String(b.dataset.shirt === shirt));
    for (const b of this.panel.querySelectorAll<HTMLButtonElement>('[data-hat]'))
      b.setAttribute('aria-pressed', String(b.dataset.hat === hat));
  }

  private buildSwatches(): void {
    const auto = button('Auto', { 'data-shirt': 'auto', class: 'swatch auto' });
    const swatches = SHIRTS.map((c) => {
      const hex = shirtHex(c);
      const b = button('', { 'data-shirt': hex, class: 'swatch', 'aria-label': `Shirt ${hex}` });
      b.style.setProperty('--c', hex);
      return b;
    });
    for (const b of [auto, ...swatches])
      b.addEventListener('click', () => {
        const value = b.dataset.shirt;
        this.draft = { ...this.draft, shirt: value === 'auto' ? undefined : value };
        this.renderChoices();
      });
    $('settings-shirts').replaceChildren(auto, ...swatches);
  }

  private buildHats(): void {
    const choices = ['auto', ...HAT_OVERRIDES] as const;
    const buttons = choices.map((h) => {
      const b = button(HAT_LABEL[h], { 'data-hat': h });
      b.addEventListener('click', () => {
        this.draft = { ...this.draft, hat: h === 'auto' ? undefined : h };
        this.renderChoices();
      });
      return b;
    });
    $('settings-hats').replaceChildren(...buttons);
  }

  private async commit(look: ProjectLook): Promise<void> {
    if (!this.project) return;
    this.status.textContent = 'Saving…';
    try {
      const saved = await this.save(withProjectLook(this.config, this.project, look));
      this.setConfig(saved);
      this.pick(this.project);
      this.status.textContent = 'Saved';
    } catch (err) {
      this.status.textContent = err instanceof Error ? err.message : 'Could not save settings.';
    }
  }
}
