import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MESSAGES, negotiateLocale, t } from '../src/index.js';
import { checkGolden, type GoldenLock } from '../src/golden.js';

const lock = JSON.parse(readFileSync(new URL('../messages/golden.lock.json', import.meta.url), 'utf8')) as GoldenLock;

describe('bilingual golden files', () => {
  it('the committed catalogs match the approved lock', () => {
    expect(checkGolden(lock)).toEqual([]);
  });

  it('fails on a missing key and on an unapproved text change', () => {
    const tampered = { ar: { ...MESSAGES.ar, 'auth.submit': 'ادخل الآن' }, en: { ...MESSAGES.en } } as Record<'ar' | 'en', Record<string, string>>;
    delete tampered.en['nav.home'];
    const errors = checkGolden(lock, tampered);
    expect(errors).toContain('missing in en: nav.home');
    expect(errors).toContain('unapproved change to ar text: auth.submit');
  });

  it('defaults to Arabic and honours English', () => {
    expect(negotiateLocale(undefined)).toBe('ar');
    expect(negotiateLocale('en-GB,en;q=0.9')).toBe('en');
    expect(t('ar', 'auth.submit')).toBe('دخول');
  });
});
