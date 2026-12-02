import ar from '../messages/ar.json' with { type: 'json' };
import en from '../messages/en.json' with { type: 'json' };

export type Locale = 'ar' | 'en';
export type MessageKey = keyof typeof ar;

/** Both catalogs are first-class and written natively in each language (DEC-053); no runtime machine translation. */
export const MESSAGES: Readonly<Record<Locale, Readonly<Record<MessageKey, string>>>> = { ar, en: en as Record<MessageKey, string> };

export const DIRECTION: Readonly<Record<Locale, 'rtl' | 'ltr'>> = { ar: 'rtl', en: 'ltr' };

export function t(locale: Locale, key: MessageKey): string {
  return MESSAGES[locale][key];
}

export function isLocale(value: unknown): value is Locale {
  return value === 'ar' || value === 'en';
}

/** Picks the request language from Accept-Language; Arabic is the default product language. */
export function negotiateLocale(acceptLanguage: string | undefined | null): Locale {
  if (!acceptLanguage) return 'ar';
  const first = acceptLanguage.split(',')[0]?.trim().toLowerCase() ?? '';
  return first.startsWith('en') ? 'en' : 'ar';
}
