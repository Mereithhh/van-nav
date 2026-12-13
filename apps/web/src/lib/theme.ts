import type { ResolvedTheme, ThemeMode } from '@van-nav/contracts';
import { normalizePresetId } from './presets.ts';

const THEME_STORAGE_KEY = 'vn_theme_mode';
const PRESET_OVERRIDE_KEY = 'vn_theme_preset_override';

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

/**
 * Returns user's explicit local theme override if set; otherwise uses server site default.
 * Keeping site default authoritative guarantees direct "/" entry and "/admin -> /" return always match.
 */
export function getSavedPreset(siteDefault = 'classic'): string {
  try {
    const override = window.localStorage.getItem(PRESET_OVERRIDE_KEY);
    if (override) return normalizePresetId(override);
  } catch {
    // ignore
  }
  return normalizePresetId(siteDefault);
}

export function hasLocalPresetOverride(): boolean {
  try {
    return Boolean(window.localStorage.getItem(PRESET_OVERRIDE_KEY));
  } catch {
    return false;
  }
}

export function savePreset(preset: string) {
  try {
    window.localStorage.setItem(PRESET_OVERRIDE_KEY, normalizePresetId(preset));
  } catch {
    // ignore
  }
}

export function clearPresetOverride() {
  try {
    window.localStorage.removeItem(PRESET_OVERRIDE_KEY);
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
