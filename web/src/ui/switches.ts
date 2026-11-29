/**
 * An On / Off switch in the settings panel: a button with aria-pressed and the word on it.
 * Calls `onChange` with the new value on each click. A missing button is skipped quietly.
 */
export function bindSwitch(id: string, initial: boolean, onChange: (on: boolean) => void): void {
  const button = document.getElementById(id);
  if (!button) return;
  let on = initial;
  const render = () => {
    button.setAttribute('aria-pressed', String(on));
    button.textContent = on ? 'On' : 'Off';
  };
  render();
  button.addEventListener('click', () => {
    on = !on;
    render();
    onChange(on);
  });
}
