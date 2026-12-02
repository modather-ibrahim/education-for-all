import { createHash } from 'node:crypto';
import { MESSAGES, type Locale } from './index.js';

export type GoldenLock = Record<Locale, Record<string, string>>;

export function hashText(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16);
}

export function computeLock(messages: Record<Locale, Record<string, string>> = MESSAGES): GoldenLock {
  const lock = { ar: {}, en: {} } as GoldenLock;
  for (const locale of ['ar', 'en'] as const) {
    for (const key of Object.keys(messages[locale]).sort()) lock[locale][key] = hashText(messages[locale][key]!);
  }
  return lock;
}

/**
 * Golden-file guard (MS-00 §5): fails on a key missing in either language, an empty text, or a text that
 * changed without being approved (re-running `approve` updates golden.lock.json, which needs review).
 */
export function checkGolden(lock: GoldenLock, messages: Record<Locale, Record<string, string>> = MESSAGES): string[] {
  const errors: string[] = [];
  const arKeys = new Set(Object.keys(messages.ar));
  const enKeys = new Set(Object.keys(messages.en));
  for (const k of arKeys) if (!enKeys.has(k)) errors.push(`missing in en: ${k}`);
  for (const k of enKeys) if (!arKeys.has(k)) errors.push(`missing in ar: ${k}`);
  for (const locale of ['ar', 'en'] as const) {
    for (const [k, v] of Object.entries(messages[locale])) {
      if (!v.trim()) errors.push(`empty ${locale} text: ${k}`);
      const approved = lock[locale]?.[k];
      if (approved === undefined) errors.push(`unapproved new ${locale} text: ${k}`);
      else if (approved !== hashText(v)) errors.push(`unapproved change to ${locale} text: ${k}`);
    }
    for (const k of Object.keys(lock[locale] ?? {})) if (!(k in messages[locale])) errors.push(`approved ${locale} text removed: ${k}`);
  }
  return errors;
}
