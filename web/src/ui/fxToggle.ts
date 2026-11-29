import { FX_KEY, parseFxPref } from '../scene/fx';

function load(): boolean {
  try {
    return parseFxPref(localStorage.getItem(FX_KEY));
  } catch {
    return true;
  }
}

function save(on: boolean): void {
  try {
    localStorage.setItem(FX_KEY, on ? '1' : '0');
  } catch {
    // Remembering the choice is optional.
  }
}

/** Wire the Effects switch in settings (celebrations and MCP couriers); calls apply() now and on change. */
export function bindFxToggle(apply: (on: boolean) => void): void {
  let on = load();
  const button = document.getElementById('fx-toggle');
  const render = () => {
    button?.setAttribute('aria-pressed', String(on));
    if (button) button.textContent = on ? 'On' : 'Off';
    apply(on);
  };
  button?.addEventListener('click', () => {
    on = !on;
    save(on);
    render();
  });
  render();
}
