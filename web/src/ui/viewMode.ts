/** How the page is shown: ?kiosk=1 (canvas only) and ?overlay=1 (transparent, for OBS). */
export interface ViewMode {
  readonly kiosk: boolean;
  readonly overlay: boolean;
}

const OFF = new Set(['0', 'false', 'no', 'off']);

const flag = (params: URLSearchParams, name: string): boolean => {
  const v = params.get(name);
  return v !== null && !OFF.has(v.toLowerCase());
};

export function parseViewMode(search: string): ViewMode {
  const params = new URLSearchParams(search);
  return { kiosk: flag(params, 'kiosk'), overlay: flag(params, 'overlay') };
}

export interface KeyInfo {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly repeat: boolean;
  /** True when focus is in a text field, so typing "p" there doesn't toggle anything. */
  readonly typing: boolean;
}

export const isPrivacyKey = (k: KeyInfo): boolean =>
  (k.key === 'p' || k.key === 'P') &&
  !k.ctrlKey &&
  !k.metaKey &&
  !k.altKey &&
  !k.repeat &&
  !k.typing;
