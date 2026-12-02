import Ajv2020Module from 'ajv/dist/2020.js';
import schema from '../catalog/catalog.schema.json' with { type: 'json' };
import { familyRegExp } from './catalog.js';
import { isValidValue } from './resolve.js';
import type { Catalog } from './types.js';

// ajv ships CommonJS; under NodeNext the class is the module itself.
const Ajv2020 = ((Ajv2020Module as unknown as { default?: unknown }).default ?? Ajv2020Module) as typeof Ajv2020Module.default;

/** Keys the owner decided must exist (ACTIVE-DECISIONS DEC-056, TADR-13, MS-00 checklist §2). */
export const REQUIRED_KEYS = [
  'locale.calendars',
  'academic.ranking',
  'family.device_mode',
  'offline.staff_write',
  'finance.multi_currency',
  'finance.bank_transfer_proof',
  'sync.reverse_path',
] as const;
export const FORBIDDEN_KEYS = ['locale.calendar'] as const;
export const STAR_FAMILY_COUNT = 12;

/** Structural (JSON Schema) and semantic validation of the catalog. Empty array = valid. */
export function validateCatalog(catalog: Catalog): string[] {
  const errors: string[] = [];
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, allowUnionTypes: true });
  const check = ajv.compile(schema);
  if (!check(catalog)) {
    for (const e of check.errors ?? []) errors.push(`schema: ${e.instancePath || '/'} ${e.message ?? ''}`);
  }

  const seen = new Set<string>();
  for (const k of catalog.keys) {
    if (seen.has(k.key)) errors.push(`duplicate key ${k.key}`);
    seen.add(k.key);
    if (k.default !== null && !isValidValue(k, k.default)) errors.push(`${k.key}: default does not match ${k.value_type}`);
    if (k.family) {
      const fam = catalog.families.find((f) => f.pattern === k.family);
      if (!fam) errors.push(`${k.key}: unknown family ${k.family}`);
      else {
        const m = familyRegExp(fam).exec(k.key);
        if (!m) errors.push(`${k.key}: does not match family pattern ${fam.pattern}`);
        else if (!fam.members.includes(m[1]!)) errors.push(`${k.key}: ${m[1]} is not a registered member of ${fam.pattern}`);
      }
    }
  }
  for (const key of REQUIRED_KEYS) if (!seen.has(key)) errors.push(`required key missing: ${key}`);
  for (const key of FORBIDDEN_KEYS) if (seen.has(key)) errors.push(`forbidden key present: ${key} (use locale.calendars)`);
  if (catalog.families.length !== STAR_FAMILY_COUNT) errors.push(`expected ${STAR_FAMILY_COUNT} star families, found ${catalog.families.length}`);
  for (const f of catalog.families) {
    if (seen.has(f.pattern)) errors.push(`family pattern ${f.pattern} must not also be a concrete key`);
    if (f.default !== null && !isValidValue(f, f.default)) errors.push(`${f.pattern}: default does not match ${f.value_type}`);
    for (const member of f.members) {
      const concrete = f.pattern.replace(/<[a-z_]+>/, member);
      const k = catalog.keys.find((x) => x.key === concrete);
      if (k && k.family !== f.pattern) errors.push(`${concrete} must declare family ${f.pattern}`);
    }
  }
  const reverse = catalog.keys.find((k) => k.key === 'sync.reverse_path');
  if (reverse && reverse.default !== 'off') errors.push('sync.reverse_path must default to off (TADR-13 §4)');
  return errors;
}
