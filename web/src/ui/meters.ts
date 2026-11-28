const KEY = 'claude-room.meters';

/** On unless this viewer turned it off. */
function load(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

function save(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    // Remembering the choice is optional.
  }
}

/** Wire the Meters button (energy bars over agents); calls apply() now and on every change. */
export function bindMetersToggle(apply: (on: boolean) => void): void {
  let on = load();
  const button = document.getElementById('meters-toggle');
  const render = () => {
    button?.setAttribute('aria-pressed', String(on));
    apply(on);
  };
  button?.addEventListener('click', () => {
    on = !on;
    save(on);
    render();
  });
  render();
}
