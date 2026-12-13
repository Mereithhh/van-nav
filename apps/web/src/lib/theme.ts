import type { ResolvedTheme, ThemeMode } from '@van-nav/contracts';
import { normalizePresetId } from './presets.ts';

const THEME_STORAGE_KEY = 'vn_theme_mode';
const PRESET_STORAGE_KEY = 'vn_theme_preset';

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  if (mode === 'light' || mode === 'dark') return mode;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function getSavedThemeMode(fallback: ThemeMode = 'system'): ThemeMode {
  try {
    const v = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    // ignore
  }
  return fallback;
}

export function saveThemeMode(mode: ThemeMode) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

export function getSavedPreset(fallback = 'studio'): string {
  try {
    const v = window.localStorage.getItem(PRESET_STORAGE_KEY);
    if (v) return normalizePresetId(v);
  } catch {
    // ignore
  }
  return normalizePresetId(fallback);
}

export function savePreset(preset: string) {
  try {
    window.localStorage.setItem(PRESET_STORAGE_KEY, normalizePresetId(preset));
  } catch {
    // ignore
  }
}

export function applyThemeAttributes(mode: ThemeMode, preset: string): ResolvedTheme {
  const resolved = resolveTheme(mode);
  const root = document.documentElement;
  root.setAttribute('data-theme', resolved);
  root.setAttribute('data-preset', normalizePresetId(preset));
  root.style.colorScheme = resolved;
  return resolved;
}
