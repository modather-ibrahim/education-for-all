import { describe, expect, it } from 'vitest';
import { CATALOG, definitionOf, exclusions, resolveKey, validateCatalog, type LayerValues } from '../src/index.js';

const L = (layer: LayerValues['layer'], values: Record<string, unknown>): LayerValues => ({ layer, source: `${layer}:test`, values });

describe('catalog source of truth', () => {
  it('passes JSON Schema and semantic validation', () => {
    expect(validateCatalog(CATALOG)).toEqual([]);
  });

  it('keeps locale.calendars only, 12 parametric families, and the DEC-056 keys', () => {
    const keys = CATALOG.keys.map((k) => k.key);
    expect(keys).toContain('locale.calendars');
    expect(keys).not.toContain('locale.calendar');
    expect(CATALOG.families).toHaveLength(12);
    for (const k of ['academic.ranking', 'family.device_mode', 'offline.staff_write', 'finance.multi_currency', 'finance.bank_transfer_proof']) {
      expect(keys).toContain(k);
    }
    expect(definitionOf('sync.reverse_path')?.default).toBe('off');
    expect(CATALOG.precedence).toEqual(['platform', 'country', 'curriculum', 'tenant', 'school']);
  });

  it('rejects a catalog that reintroduces the singular key or breaks the merge rules', () => {
    const broken = structuredClone(CATALOG) as unknown as { keys: Array<Record<string, unknown>> };
    broken.keys.push({ ...broken.keys.find((k) => k['key'] === 'locale.calendars')!, key: 'locale.calendar' });
    const cap = broken.keys.find((k) => k['key'] === 'trust.support_access.max_hours')!;
    delete cap['direction'];
    const errors = validateCatalog(broken as never);
    expect(errors).toContain('forbidden key present: locale.calendar (use locale.calendars)');
    expect(errors.some((e) => e.includes("must have required property 'direction'"))).toBe(true);
  });

  it('resolves a member of a star family through its parametric definition', () => {
    expect(definitionOf('channels.whatsapp')).toMatchObject({ kind: 'entitlement', owner_layer: 'tenant' });
    expect(definitionOf('channels.whatsapp.marketing')).toMatchObject({ kind: 'compliance', merge: 'min' });
  });
});

describe('effective value calculator — the five resolution kinds (MS-00 §2)', () => {
  it('compliance: the narrowest wins; lower layers may tighten, never relax', () => {
    // max: a higher minimum cell size is stricter
    const tighten = resolveKey('analytics.min_cell_size', [L('country', { 'analytics.min_cell_size': 5 }), L('school', { 'analytics.min_cell_size': 10 })]);
    expect(tighten.value).toBe(10);
    const relax = resolveKey('analytics.min_cell_size', [L('country', { 'analytics.min_cell_size': 5 }), L('school', { 'analytics.min_cell_size': 3 })]);
    expect(relax.value).toBe(5);
    expect(exclusions(relax)[0]?.reason).toMatch(/would loosen/);
    // locked: a school cannot change the market code
    const locked = resolveKey('market.code', [L('country', { 'market.code': 'UAE' }), L('school', { 'market.code': 'SD' })]);
    expect(locked.value).toBe('UAE');
    expect(exclusions(locked)[0]?.reason).toBe('locked by country');
    // union: required MFA roles can be extended, never reduced
    const mfa = resolveKey('auth.mfa.required_roles', [L('tenant', { 'auth.mfa.required_roles': ['admissions'] })]);
    expect(mfa.value).toEqual(['administration', 'finance', 'safeguarding', 'clinic', 'admissions']);
  });

  it('ceiling: the upper layer sets the cap, lower layers choose beneath it', () => {
    const r = resolveKey('ai.stage.ceiling', [L('country', { 'ai.stage.ceiling': 2 }), L('tenant', { 'ai.stage.ceiling': 1 }), L('school', { 'ai.stage.ceiling': 2 })]);
    expect(r.value).toBe(1); // the school cannot climb back above the tenant's choice
    const above = resolveKey('trust.support_access.max_hours', [L('school', { 'trust.support_access.max_hours': 96 })]);
    expect(above.value).toBe(72);
  });

  it('preference: the nearest layer wins', () => {
    const r = resolveKey('admissions.offer.deadline', [L('country', { 'admissions.offer.deadline': 21 }), L('tenant', { 'admissions.offer.deadline': 10 }), L('school', { 'admissions.offer.deadline': 7 })]);
    expect(r.value).toBe(7);
    const fallback = resolveKey('admissions.offer.deadline', []);
    expect(fallback.value).toBe(14);
  });

  it('entitlement: the package (tenant) grants, the school activates within it', () => {
    expect(resolveKey('module.finance', [L('tenant', { 'module.finance': true })]).value).toBe(true);
    expect(resolveKey('module.finance', [L('tenant', { 'module.finance': true }), L('school', { 'module.finance': false })]).value).toBe(false);
    const notSold = resolveKey('module.finance', [L('tenant', { 'module.finance': false }), L('school', { 'module.finance': true })]);
    expect(notSold.value).toBe(false);
    expect(exclusions(notSold)).toHaveLength(1);
  });

  it('ops: operator-only and wins over everything (kill switch)', () => {
    const region = resolveKey('tenant.region', [L('platform', { 'tenant.region': 'uae-1' }), L('tenant', { 'tenant.region': 'ksa-1' })]);
    expect(region.value).toBe('uae-1');
    const killed = resolveKey('module.finance', [L('tenant', { 'module.finance': true }), L('school', { 'module.finance': true })], {
      killSwitches: new Set(['ops.kill.module.finance']),
    });
    expect(killed.value).toBe(false);
    expect(killed.trace.at(-1)).toMatchObject({ layer: 'ops', outcome: 'ops_kill' });
  });

  it('intersection: an allow-list request keeps only what the owner permits and reports the rest', () => {
    const r = resolveKey('payments.rails', [L('country', { 'payments.rails': ['card', 'wallet'] }), L('school', { 'payments.rails': ['card', 'cash'] })]);
    expect(r.value).toEqual(['card']);
    expect(exclusions(r)).toEqual([{ layer: 'school', source: 'school:test', items: ['cash'], reason: 'not permitted by country' }]);
  });

  it('refuses values of the wrong type instead of coercing them', () => {
    const r = resolveKey('ai.stage.ceiling', [L('country', { 'ai.stage.ceiling': '4' })]);
    expect(r.value).toBe(2);
    expect(r.trace[1]).toMatchObject({ outcome: 'invalid' });
  });
});
