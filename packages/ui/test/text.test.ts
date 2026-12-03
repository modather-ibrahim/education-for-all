// @vitest-environment node
// MS-02 S0 — arNormalize (contract §B; mirror of app.ar_normalize as intended).
import { describe, expect, it } from 'vitest';
import { arNormalize } from '../src/text.js';

describe('arNormalize', () => {
  it.each([
    ['harakat (fatha, damma, kasra, shadda, tanwin)', 'مُحَمَّدٌ', 'محمد'],
    ['sukun and kasratan', 'قَلْبٍ', 'قلب'],
    ['superscript alef U+0670', 'هٰذا', 'هذا'],
    ['wavy hamza below U+065F (end of the strip range)', 'بٟيت', 'بيت'],
    ['tanwin fath U+064B (start of the strip range)', 'كتاباً', 'كتابا'],
    ['tatweel U+0640', 'ســـلام', 'سلام'],
  ])('strips %s', (_label, input, expected) => {
    expect(arNormalize(input)).toBe(expected);
  });

  it.each([
    ['أ → ا', 'أحمد', 'احمد'],
    ['إ → ا', 'إيمان', 'ايمان'],
    ['آ → ا (and ة → ه)', 'آمنة', 'امنه'],
    ['ٱ → ا', 'ٱلكتاب', 'الكتاب'],
    ['ى → ي', 'مستشفى', 'مستشفي'],
    ['ة → ه', 'مدرسة', 'مدرسه'],
    ['ؤ → و', 'مؤمن', 'مومن'],
    ['ئ → ي', 'رئيس', 'رييس'],
  ])('maps %s', (_label, input, expected) => {
    expect(arNormalize(input)).toBe(expected);
  });

  it('maps Arabic-Indic digits ٠–٩ to 0–9', () => {
    expect(arNormalize('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
    expect(arNormalize('٣')).toBe('3'); // the SQL defect (digits stripped) must not be mirrored
  });

  it('maps Extended Arabic-Indic digits ۰–۹ to 0–9', () => {
    expect(arNormalize('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789');
  });

  it('lower-cases Latin text', () => {
    expect(arNormalize('Test STUDENT')).toBe('test student');
  });

  it('collapses whitespace runs to one space and trims', () => {
    expect(arNormalize('  أ   ب\t\nج  ')).toBe('ا ب ج');
    expect(arNormalize(' طالب  تجريبي ')).toBe('طالب تجريبي');
  });

  it('handles mixed Arabic, Latin and digits in one string', () => {
    expect(arNormalize('  الصفّ ٣ب  Class 3B ')).toBe('الصف 3ب class 3b');
  });

  it('returns an empty string for empty or whitespace-only input', () => {
    expect(arNormalize('')).toBe('');
    expect(arNormalize('   ')).toBe('');
  });

  it('is idempotent', () => {
    for (const s of ['مُحَمَّدٌ', 'آمنة ٱلمعلمة', 'مدرسة  الاختبار ٣', 'Grade ۷']) {
      expect(arNormalize(arNormalize(s))).toBe(arNormalize(s));
    }
  });

  it('makes variant spellings compare equal (what CMP-04 search relies on)', () => {
    expect(arNormalize('أَحمد')).toBe(arNormalize('احمد'));
    expect(arNormalize('مدرسة')).toBe(arNormalize('مدرسه'));
    expect(arNormalize('مصطفى')).toBe(arNormalize('مصطفي'));
  });
});
