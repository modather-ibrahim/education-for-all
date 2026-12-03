/**
 * Arabic search normalisation (CMP-04, T108 §6.2) — the browser mirror of SQL `app.ar_normalize`
 * (packages/db/migrations/0000_foundation_functions.sql) as intended:
 * strip harakat U+064B–U+065F, superscript alef U+0670 and tatweel U+0640; fold alef/yaa/taa-marbuta/hamza
 * forms; map Arabic-Indic (U+0660–U+0669) and Extended Arabic-Indic (U+06F0–U+06F9) digits to 0–9;
 * lower-case; collapse whitespace; trim.
 *
 * Known difference (F-S0-1, docs/MS-02-S0-DESIGN-NOTES.md §4): the SQL strip range U+064B–U+0670 also covers
 * U+0660–U+0669, so SQL deletes Arabic-Indic digits. That SQL defect is fixed in MS-02 S2; this function maps them.
 */
const STRIP = /[ً-ٰٟـ]/g;
const FOLD: Readonly<Record<string, string>> = {
  'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ة': 'ه', 'ؤ': 'و', 'ئ': 'ي',
};
const FOLD_RE = /[أإآٱىةؤئ]/g;
const DIGITS = /[٠-٩۰-۹]/g;

export function arNormalize(input: string): string {
  return input
    .replace(DIGITS, (d) => String((d.codePointAt(0) ?? 0) & 0x0f))
    .replace(STRIP, '')
    .replace(FOLD_RE, (ch) => FOLD[ch] ?? ch)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Arabic-Indic and Extended Arabic-Indic digits → Western digits (identifiers and typed dates, T108 §3.4). */
export function toWesternDigits(input: string): string {
  return input.replace(DIGITS, (d) => String((d.codePointAt(0) ?? 0) & 0x0f));
}
