import { useEffect, useState } from 'preact/hooks';
import type { Units } from '../domain/units';

export interface Settings {
  units: Units;
  theme: 'auto' | 'light' | 'dark';
  imagery: 'esri' | 'linz';
  linzKey: string;
  keepAwake: boolean;
  /** Practice mode: tap "Move me" then the map to pretend to be there. For testing at home. */
  fakeGps: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  units: 'm',
  theme: 'auto',
  imagery: 'esri',
  linzKey: '',
  keepAwake: true,
  fakeGps: false,
};

const KEY = 'nz-golf:settings';
const listeners = new Set<(s: Settings) => void>();

function load(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

let current = load();

export const getSettings = () => current;

export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage full or blocked: keep the change for this visit */
  }
  applyTheme();
  listeners.forEach((l) => l(current));
}

export function useSettings(): Settings {
  const [s, set] = useState(current);
  useEffect(() => {
    listeners.add(set);
    return () => void listeners.delete(set);
  }, []);
  return s;
}

export function applyTheme() {
  const root = document.documentElement;
  if (current.theme === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', current.theme);
}
