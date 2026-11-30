/**
 * The Bug Hunt switch in Settings > Games, added while the games are on and taken out with
 * them. Saved in the office's config, so every tab on this computer follows it.
 */
export interface BugSwitch {
  render(on: boolean): void;
  remove(): void;
}

const HINT =
  'Each real failed step becomes a small bug on the floor. Squash it for a coin. A bug whose step worked later turns gold and pays more.';

export function mountBugSwitch(onClick: () => void): BugSwitch {
  const box = document.getElementById('settings-games-box');
  const row = document.createElement('div');
  row.className = 'settings-row';
  const label = document.createElement('span');
  label.textContent = 'Bug hunt';
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'settings-bug-hunt';
  button.className = 'switch';
  button.addEventListener('click', onClick);
  row.append(label, button);
  const hint = document.createElement('p');
  hint.className = 'settings-hint';
  hint.textContent = HINT;
  box?.append(row, hint);
  return {
    render(on) {
      button.setAttribute('aria-pressed', String(on));
      button.textContent = on ? 'On' : 'Off';
    },
    remove() {
      row.remove();
      hint.remove();
    },
  };
}
