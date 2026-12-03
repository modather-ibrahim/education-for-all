/**
 * Hijri (Umm al-Qura) ⇄ Gregorian helpers for CMP-05 (T108 §3.4, T098 §4.4).
 * The authority is the Umm al-Qura table shipped with ICU (`Intl`, calendar `islamic-umalqura`); no
 * arithmetic approximation is trusted on its own. Dates are calendar days (ISO `YYYY-MM-DD`, UTC-anchored).
 */
import { toWesternDigits } from './text.js';

export type Calendar = 'gregory' | 'islamic-umalqura';
export interface HijriDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}
export interface DualDate {
  readonly iso: string;
  readonly inputCalendar: Calendar;
}

const DAY_MS = 86_400_000;
const hijriParts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

export function isoToUtcMs(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`);
}
export function utcMsToIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function hijriOfMs(ms: number): HijriDate {
  let year = 0;
  let month = 0;
  let day = 0;
  for (const p of hijriParts.formatToParts(new Date(ms))) {
    if (p.type === 'year') year = Number.parseInt(p.value, 10);
    else if (p.type === 'month') month = Number.parseInt(p.value, 10);
    else if (p.type === 'day') day = Number.parseInt(p.value, 10);
  }
  return { year, month, day };
}

export function toHijri(iso: string): HijriDate {
  return hijriOfMs(isoToUtcMs(iso));
}

// Anchor: 1 Muharram 1448 = 2026-06-16 (Umm al-Qura). Mean lunar month 29.530589 days.
const ANCHOR_MS = Date.UTC(2026, 5, 16);
const ordinal = (h: HijriDate) => h.year * 400 + h.month * 31 + h.day;

/**
 * Gregorian ISO date of a Hijri date. If the Hijri day does not exist (e.g. day 30 of a 29-day month) the
 * result is the following day — use `isValidHijri` / `parseDateText` when validity matters.
 */
export function fromHijri(h: HijriDate): string {
  let ms = ANCHOR_MS + Math.round(((h.year - 1448) * 12 + (h.month - 1)) * 29.530589 + (h.day - 1)) * DAY_MS;
  // Converge on the target with whole-day corrections (the estimate is within a few days).
  for (let i = 0; i < 8; i++) {
    const c = hijriOfMs(ms);
    const delta = Math.round((h.year - c.year) * 354.367 + (h.month - c.month) * 29.530589 + (h.day - c.day));
    if (delta === 0) break;
    ms += delta * DAY_MS;
  }
  for (let k = -3; k <= 3; k++) {
    const m = ms + k * DAY_MS;
    const c = hijriOfMs(m);
    if (c.year === h.year && c.month === h.month && c.day === h.day) return utcMsToIso(m);
  }
  // Non-existent Hijri day (e.g. 30 in a 29-day month): the first day after it.
  for (let k = -3; k <= 4; k++) {
    const m = ms + k * DAY_MS;
    if (ordinal(hijriOfMs(m)) > ordinal(h)) return utcMsToIso(m);
  }
  return utcMsToIso(ms);
}

export function isValidHijri(h: HijriDate): boolean {
  if (!Number.isInteger(h.year) || !Number.isInteger(h.month) || !Number.isInteger(h.day)) return false;
  if (h.month < 1 || h.month > 12 || h.day < 1 || h.day > 30) return false;
  const back = toHijri(fromHijri(h));
  return back.year === h.year && back.month === h.month && back.day === h.day;
}

export function isValidGregorian(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || year < 1 || year > 9999 || month < 1 || month > 12 || day < 1) return false;
  return day <= daysInGregorianMonth(year, month);
}

export function daysInGregorianMonth(year: number, month: number): number {
  const d = new Date(0);
  d.setUTCFullYear(year, month, 0);
  return d.getUTCDate();
}

export function gregorianIso(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Number of days in a Hijri month (29 or 30) per Umm al-Qura. */
export function daysInHijriMonth(year: number, month: number): number {
  return isValidHijri({ year, month, day: 30 }) ? 30 : 29;
}

const ISO_LIKE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const DMY = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

/**
 * Parses typed text in the active calendar: `YYYY-MM-DD` or `D/M/YYYY`, Western or Arabic-Indic digits.
 * Returns the Gregorian ISO date, or null when the text is not a real date in that calendar.
 */
export function parseDateText(text: string, calendar: Calendar): string | null {
  const t = toWesternDigits(text).trim();
  let year: number;
  let month: number;
  let day: number;
  const iso = ISO_LIKE.exec(t);
  const dmy = DMY.exec(t);
  if (iso) [year, month, day] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (dmy) [day, month, year] = [Number(dmy[1]), Number(dmy[2]), Number(dmy[3])];
  else return null;
  if (calendar === 'gregory') return isValidGregorian(year, month, day) ? gregorianIso(year, month, day) : null;
  const h = { year, month, day };
  return isValidHijri(h) ? fromHijri(h) : null;
}
