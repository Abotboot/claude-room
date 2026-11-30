/** Small per-browser switches, remembered in localStorage when the browser allows it. */

const STUCK_KEY = 'claude-room.stuck-alerts';
export function loadStuckAlerts(): boolean {
  try {
    return localStorage.getItem(STUCK_KEY) !== '0';
  } catch {
    return true;
  }
}
export function saveStuckAlerts(on: boolean): void {
  try {
    localStorage.setItem(STUCK_KEY, on ? '1' : '0');
  } catch {
    // Not remembered in a private window.
  }
}

const HIDE_NAMES_KEY = 'claude-room.hide-names';
export function loadHideNames(): boolean {
  try {
    return localStorage.getItem(HIDE_NAMES_KEY) === '1';
  } catch {
    return false;
  }
}
export function saveHideNames(on: boolean): void {
  try {
    localStorage.setItem(HIDE_NAMES_KEY, on ? '1' : '0');
  } catch {
    // Not remembered in a private window.
  }
}

const FOCUS_KEY = 'claude-room.focus';
export function loadFocus(): boolean {
  try {
    return localStorage.getItem(FOCUS_KEY) === '1';
  } catch {
    return false;
  }
}
export function saveFocus(on: boolean): void {
  try {
    localStorage.setItem(FOCUS_KEY, on ? '1' : '0');
  } catch {
    // Not remembered in a private window.
  }
}

const COFFEE_TALK_KEY = 'claude-room.coffee-talk';
export function loadCoffeeTalk(): boolean {
  try {
    return localStorage.getItem(COFFEE_TALK_KEY) !== '0';
  } catch {
    return true;
  }
}
export function saveCoffeeTalk(on: boolean): void {
  try {
    localStorage.setItem(COFFEE_TALK_KEY, on ? '1' : '0');
  } catch {
    // Not remembered in a private window.
  }
}

const SURPRISES_KEY = 'claude-room.surprises';
export function loadSurprises(): boolean {
  try {
    return localStorage.getItem(SURPRISES_KEY) !== '0';
  } catch {
    return true;
  }
}
export function saveSurprises(on: boolean): void {
  try {
    localStorage.setItem(SURPRISES_KEY, on ? '1' : '0');
  } catch {
    // Not remembered in a private window.
  }
}
