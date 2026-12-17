import { isValidMinutes } from './focusClock.ts';

export type FocusEntry = 'astro' | 'plan' | 'free';

export type FocusChoice =
  | { mode: 'timed'; minutes: number }
  | { mode: 'open' };

export const FOCUS_PREFS_KEY = 'mine_focus_prefs_v1';

const DEFAULTS: Record<FocusEntry, FocusChoice> = {
  astro: { mode: 'timed', minutes: 10 },
  plan: { mode: 'timed', minutes: 15 },
  free: { mode: 'timed', minutes: 10 },
};

let memoryPrefs: Partial<Record<FocusEntry, FocusChoice>> = {};

function sanitizeChoice(entry: FocusEntry, raw: unknown): FocusChoice | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.mode === 'open') {
    return entry === 'free' ? { mode: 'open' } : null;
  }
  if (obj.mode === 'timed' && isValidMinutes(obj.minutes)) {
    return { mode: 'timed', minutes: obj.minutes };
  }
  return null;
}

function readAll(): Partial<Record<FocusEntry, FocusChoice>> {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(FOCUS_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object') {
          const clean: Partial<Record<FocusEntry, FocusChoice>> = {};
          for (const entry of ['astro', 'plan', 'free'] as const) {
            const valid = sanitizeChoice(entry, parsed[entry]);
            if (valid) clean[entry] = valid;
          }
          memoryPrefs = { ...memoryPrefs, ...clean };
          return memoryPrefs;
        }
      }
    }
  } catch {
    // Private mode / blocked storage: fall back to in-memory prefs
  }
  return memoryPrefs;
}

export function loadFocusPref(entry: FocusEntry): FocusChoice {
  const all = readAll();
  return all[entry] ?? DEFAULTS[entry];
}

export function loadTimedFocusPref(entry: 'astro' | 'plan'): number {
  const choice = loadFocusPref(entry);
  return choice.mode === 'timed' ? choice.minutes : (DEFAULTS[entry] as { mode: 'timed'; minutes: number }).minutes;
}

export function saveFocusPref(entry: FocusEntry, choice: FocusChoice): boolean {
  const valid = sanitizeChoice(entry, choice);
  if (!valid) return false;
  const next = { ...readAll(), [entry]: valid };
  memoryPrefs = next;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(FOCUS_PREFS_KEY, JSON.stringify(next));
    }
    return true;
  } catch {
    // Storage unavailable; kept in memory for current session
    return false;
  }
}

export function clearFocusPrefs(): void {
  memoryPrefs = {};
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(FOCUS_PREFS_KEY);
    }
  } catch {
    // Ignore storage unavailability
  }
}
