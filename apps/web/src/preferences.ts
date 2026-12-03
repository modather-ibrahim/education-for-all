import { isLocale, type Locale } from '@pc/i18n';
import { applyDisplayPreferences, type Density, type ThemePreference } from '@pc/ui';

export interface DisplayPreferences {
  readonly locale: Locale;
  readonly theme: ThemePreference;
  readonly density: Density;
}

const KEY = 'pc.display';
const THEMES: readonly ThemePreference[] = ['system', 'light', 'dark'];
const DENSITIES: readonly Density[] = ['comfortable', 'compact'];
const isTheme = (v: unknown): v is ThemePreference => THEMES.includes(v as ThemePreference);
const isDensity = (v: unknown): v is Density => DENSITIES.includes(v as Density);

/**
 * Display preferences: URL query (`?lang=&theme=&density=`, used for review links) wins over the saved
 * choice, which wins over the defaults (Arabic, follow the device theme, comfortable density).
 */
export function loadPreferences(search: string = window.location.search): DisplayPreferences {
  let saved: Partial<Record<keyof DisplayPreferences, unknown>> = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as typeof saved;
  } catch {
    saved = {};
  }
  const q = new URLSearchParams(search);
  const pick = <T,>(guard: (v: unknown) => v is T, fallback: T, ...candidates: unknown[]): T => (candidates.find(guard) as T | undefined) ?? fallback;
  return {
    locale: pick(isLocale, 'ar', q.get('lang'), saved.locale),
    theme: pick(isTheme, 'system', q.get('theme'), saved.theme),
    density: pick(isDensity, 'comfortable', q.get('density'), saved.density),
  };
}

export function savePreferences(prefs: DisplayPreferences): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable (private mode): preferences last for this page only */
  }
}

/** Applies preferences to <html> before React renders, so there is no direction or theme flash (RTL-01). */
export function applyBeforeRender(prefs: DisplayPreferences): void {
  const root = document.documentElement;
  root.lang = prefs.locale;
  root.dir = prefs.locale === 'ar' ? 'rtl' : 'ltr';
  applyDisplayPreferences(prefs.theme, prefs.density, root);
}
