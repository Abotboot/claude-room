import { clampVolume, loadPrefs, savePrefs, type SoundPrefs } from '../audio/prefs';

/** Wire the bar's sound button and the volume and lo-fi controls in settings. Sound starts off unless remembered. */
export function bindSoundControls(apply: (prefs: SoundPrefs) => void): SoundPrefs {
  let prefs = loadPrefs();
  const sound = document.getElementById('sound-toggle') as HTMLButtonElement | null;
  const lofi = document.getElementById('lofi-toggle') as HTMLButtonElement | null;
  const volume = document.getElementById('sound-volume') as HTMLInputElement | null;
  const extras = document.getElementById('sound-extras');
  const label = sound?.querySelector('.label');

  const render = () => {
    sound?.setAttribute('aria-pressed', String(prefs.enabled));
    if (label) label.textContent = prefs.enabled ? 'Sound on' : 'Sound off';
    lofi?.setAttribute('aria-pressed', String(prefs.lofi));
    if (lofi) lofi.textContent = prefs.lofi ? 'On' : 'Off';
    if (volume) volume.value = String(Math.round(prefs.volume * 100));
    if (extras) extras.hidden = !prefs.enabled;
  };
  const update = (next: SoundPrefs) => {
    prefs = next;
    savePrefs(prefs);
    render();
    apply(prefs);
  };

  sound?.addEventListener('click', () => update({ ...prefs, enabled: !prefs.enabled }));
  lofi?.addEventListener('click', () => update({ ...prefs, lofi: !prefs.lofi }));
  volume?.addEventListener('input', () =>
    update({ ...prefs, volume: clampVolume(Number(volume.value) / 100) }),
  );
  render();
  return prefs;
}
