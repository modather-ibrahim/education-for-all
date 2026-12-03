import { t, type Locale, type MessageKey } from '@pc/i18n';
import { createContext, useContext } from 'react';
import type { DisplayPreferences } from './preferences.js';

export interface PreferencesContextValue {
  readonly prefs: DisplayPreferences;
  readonly update: (patch: Partial<DisplayPreferences>) => void;
}

export const PreferencesContext = createContext<PreferencesContextValue>({
  prefs: { locale: 'ar', theme: 'system', density: 'comfortable' },
  update: () => undefined,
});

export const usePreferences = () => useContext(PreferencesContext);

export function useT(): (key: MessageKey) => string {
  const { prefs } = usePreferences();
  return (key: MessageKey) => t(prefs.locale, key);
}

export function useLocale(): Locale {
  return usePreferences().prefs.locale;
}
