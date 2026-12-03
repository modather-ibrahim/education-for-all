// @vitest-environment node
// MS-02 S0 — Hijri (Umm al-Qura) / Gregorian helpers (contract §C, CMP-05 helpers).
// Authority: Intl `islamic-umalqura` (ICU). T108 §3.4's "15 Jumada al-Ula 1448 = 27 October 2026"
// is a format illustration; the Umm al-Qura table gives 16 (finding recorded in docs, spec not edited).
import { describe, expect, it } from 'vitest';
import { fromHijri, parseDateText, toHijri } from '../src/calendar.js';

const oracle = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});
function umalqura(iso: string): { year: number; month: number; day: number } {
  const parts = Object.fromEntries(oracle.formatToParts(new Date(`${iso}T00:00:00Z`)).map((p) => [p.type, p.value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
}
function* isoDays(fromIso: string, toIso: string): Generator<string> {
  const end = Date.parse(`${toIso}T00:00:00Z`);
  for (let t = Date.parse(`${fromIso}T00:00:00Z`); t <= end; t += 86_400_000) yield new Date(t).toISOString().slice(0, 10);
}

describe('toHijri / fromHijri (Umm al-Qura)', () => {
  it('2026-10-27 is 16 Jumada al-Ula (month 5) 1448 — the Umm al-Qura value, not the §3.4 illustration', () => {
    expect(toHijri('2026-10-27')).toEqual({ year: 1448, month: 5, day: 16 });
    expect(fromHijri({ year: 1448, month: 5, day: 16 })).toBe('2026-10-27');
  });

  it('2026-10-12 is 1 Jumada al-Ula 1448 and the day before is 30 Rabi al-Akhir', () => {
    expect(toHijri('2026-10-12')).toEqual({ year: 1448, month: 5, day: 1 });
    expect(fromHijri({ year: 1448, month: 5, day: 1 })).toBe('2026-10-12');
    expect(toHijri('2026-10-11')).toEqual({ year: 1448, month: 4, day: 30 });
  });

  it('crosses Hijri year boundaries (1 Muharram 1448 = 2026-06-16)', () => {
    expect(toHijri('2026-06-16')).toEqual({ year: 1448, month: 1, day: 1 });
    expect(fromHijri({ year: 1448, month: 1, day: 1 })).toBe('2026-06-16');
    expect(toHijri('2026-06-15').year).toBe(1447);
  });

  it('matches the Intl Umm al-Qura table and round-trips for every day of 2025-01-01..2026-12-31', () => {
    let n = 0;
    for (const iso of isoDays('2025-01-01', '2026-12-31')) {
      const h = toHijri(iso);
      expect(h, iso).toEqual(umalqura(iso));
      expect(fromHijri(h), iso).toBe(iso);
      n++;
    }
    expect(n).toBe(730);
  });
});

describe('parseDateText', () => {
  it.each([
    ['2026-10-27', '2026-10-27'],
    ['27/10/2026', '2026-10-27'],
    ['7/1/2026', '2026-01-07'],
    ['2024-02-29', '2024-02-29'],
    ['29/2/2024', '2024-02-29'],
  ])('gregory %s → %s', (text, iso) => {
    expect(parseDateText(text, 'gregory')).toBe(iso);
  });

  it.each([
    ['1448-05-16', '2026-10-27'],
    ['16/5/1448', '2026-10-27'],
    ['1/5/1448', '2026-10-12'],
    ['1448-05-30', '2026-11-10'], // Jumada al-Ula 1448 has 30 days
    ['1/1/1448', '2026-06-16'],
  ])('islamic-umalqura %s → %s', (text, iso) => {
    expect(parseDateText(text, 'islamic-umalqura')).toBe(iso);
  });

  it('accepts Arabic-Indic and Extended Arabic-Indic digits', () => {
    expect(parseDateText('٢٧/١٠/٢٠٢٦', 'gregory')).toBe('2026-10-27');
    expect(parseDateText('٢٠٢٦-١٠-٢٧', 'gregory')).toBe('2026-10-27');
    expect(parseDateText('١٦/٥/١٤٤٨', 'islamic-umalqura')).toBe('2026-10-27');
    expect(parseDateText('۱۴۴۸-۰۵-۱۶', 'islamic-umalqura')).toBe('2026-10-27');
  });

  it('interprets the same text in the active calendar', () => {
    expect(parseDateText('1/5/1448', 'islamic-umalqura')).not.toBe(parseDateText('1/5/1448', 'gregory'));
  });

  it.each([
    ['2026-02-30', 'gregory'],
    ['30/2/2026', 'gregory'],
    ['2025-02-29', 'gregory'],
    ['31/4/2026', 'gregory'],
    ['2026-13-01', 'gregory'],
    ['2026-00-10', 'gregory'],
    ['0/1/2026', 'gregory'],
    ['1448-13-01', 'islamic-umalqura'],
    ['1448-03-30', 'islamic-umalqura'], // Rabi al-Awwal 1448 has 29 days
    ['30/6/1448', 'islamic-umalqura'], // Jumada al-Akhirah 1448 has 29 days
    ['', 'gregory'],
    ['   ', 'islamic-umalqura'],
    ['not a date', 'gregory'],
    ['2026/10/27/1', 'gregory'],
    ['27-10', 'gregory'],
  ] as const)('%j in %s → null', (text, calendar) => {
    expect(parseDateText(text, calendar)).toBeNull();
  });
});
