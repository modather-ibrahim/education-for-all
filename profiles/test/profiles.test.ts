import { describe, expect, it } from 'vitest';
import { exclusions } from '@pc/flags-catalog';
import { COUNTRIES, CURRICULA, CurriculumNotPermittedError, effectiveSettings, validateProfiles } from '../src/index.js';

describe('profile registry', () => {
  it('every registered profile is valid against the schema and the catalog', () => {
    expect(validateProfiles()).toEqual([]);
  });

  it('registers the four country profiles and the curricula at build time', () => {
    expect(Object.keys(COUNTRIES).sort()).toEqual(['KSA', 'SD-INPERSON', 'SD-ONLINE', 'UAE']);
    expect(Object.keys(CURRICULA).sort()).toEqual(['KSA-NATIONAL', 'SD', 'UK']);
    expect(COUNTRIES.UAE.currency).toBe('AED');
  });
});

describe('country and curriculum are separate axes (T139 §6.1, DEC-056)', () => {
  const keys = ['payments.rails', 'finance.multi_currency', 'finance.bank_transfer_proof', 'academic.ranking', 'market.code'];

  it('a Sudanese-curriculum school in a UAE cell: forbidden country-axis requests are excluded automatically', () => {
    const eff = effectiveSettings({ country: 'UAE', curriculum: 'SD' }, keys);
    // Curriculum axis applies: ranking is on for the Sudanese curriculum.
    expect(eff.get('academic.ranking')?.value).toBe(true);
    // Country axis wins: the curriculum cannot add a payment rail the UAE profile does not allow …
    expect(eff.get('payments.rails')?.value).toEqual(['card', 'wallet', 'installments', 'pdc']);
    expect(exclusions(eff.get('payments.rails')!)).toEqual([
      { layer: 'curriculum', source: 'curriculum:SD@2026.12.0', items: ['bank_transfer_proof'], reason: 'not permitted by country' },
    ]);
    // … nor switch on capabilities the UAE profile keeps off.
    expect(eff.get('finance.multi_currency')?.value).toBe(false);
    expect(eff.get('finance.bank_transfer_proof')?.value).toBe(false);
    expect(exclusions(eff.get('finance.multi_currency')!)[0]?.reason).toMatch(/would loosen/);
    expect(eff.get('market.code')?.value).toBe('UAE');
  });

  it('the same curriculum under SD-ONLINE gets what its country allows', () => {
    const eff = effectiveSettings({ country: 'SD-ONLINE', curriculum: 'SD' }, keys);
    expect(eff.get('finance.multi_currency')?.value).toBe(true);
    expect(eff.get('finance.bank_transfer_proof')?.value).toBe(true);
    expect(eff.get('payments.rails')?.value).toEqual(['bank_transfer_proof', 'card', 'wallet']);
  });

  it('refuses a curriculum the country does not permit', () => {
    expect(() => effectiveSettings({ country: 'UAE', curriculum: 'KSA-NATIONAL' })).toThrow(CurriculumNotPermittedError);
  });

  it('tenant and school can only tighten what country and curriculum produced', () => {
    const eff = effectiveSettings({ country: 'UAE', curriculum: 'SD', tenant: { 'payments.rails': ['card', 'pdc', 'cash'] }, school: { 'academic.ranking': false } }, keys);
    expect(eff.get('payments.rails')?.value).toEqual(['card', 'pdc']);
    expect(eff.get('academic.ranking')?.value).toBe(false); // preference: the school decides
  });
});
