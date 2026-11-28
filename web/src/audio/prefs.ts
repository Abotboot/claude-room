/** Sound settings for this browser. Everything is off until the viewer turns it on. */
export interface SoundPrefs {
  readonly enabled: boolean;
  readonly lofi: boolean;
  readonly volume: number;
}

export const DEFAULT_PREFS: SoundPrefs = Object.freeze({
  enabled: false,
  lofi: false,
  volume: 0.5,
});
const KEY = 'claude-room.sound';

export const clampVolume = (v: number): number =>
  Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT_PREFS.volume;

/** Read stored prefs defensively: storage content is untrusted and may be anything. */
export function parsePrefs(raw: string | null): SoundPrefs {
  if (!raw) return DEFAULT_PREFS;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return DEFAULT_PREFS;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return DEFAULT_PREFS;
  const o = data as Record<string, unknown>;
  return {
    enabled: typeof o.enabled === 'boolean' ? o.enabled : DEFAULT_PREFS.enabled,
    lofi: typeof o.lofi === 'boolean' ? o.lofi : DEFAULT_PREFS.lofi,
    volume: typeof o.volume === 'number' ? clampVolume(o.volume) : DEFAULT_PREFS.volume,
  };
}

export const serializePrefs = (p: SoundPrefs): string =>
  JSON.stringify({ enabled: p.enabled, lofi: p.lofi, volume: p.volume });

export function loadPrefs(): SoundPrefs {
  try {
    return parsePrefs(localStorage.getItem(KEY));
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(p: SoundPrefs): void {
  try {
    localStorage.setItem(KEY, serializePrefs(p));
  } catch {
    // Remembering the choice is optional.
  }
}
