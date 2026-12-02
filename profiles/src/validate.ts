import Ajv2020Module from 'ajv/dist/2020.js';
import { definitionOf, isValidValue } from '@pc/flags-catalog';
import schema from '../profile.schema.json' with { type: 'json' };
import { COUNTRIES, CURRICULA, type ProfileDocument } from './registry.js';

const Ajv2020 = ((Ajv2020Module as unknown as { default?: unknown }).default ?? Ajv2020Module) as typeof Ajv2020Module.default;

/** Validates every registered profile: JSON Schema, axis/id coherence, catalog keys and value types. */
export function validateProfiles(): string[] {
  const ajv = new Ajv2020({ allErrors: true, strict: true, validateFormats: false });
  const check = ajv.compile(schema);
  const errors: string[] = [];
  const all: Array<[string, ProfileDocument, 'country' | 'curriculum']> = [
    ...Object.entries(COUNTRIES).map(([code, a]) => [code, a.profile, 'country'] as [string, ProfileDocument, 'country']),
    ...Object.entries(CURRICULA).map(([code, p]) => [code, p, 'curriculum'] as [string, ProfileDocument, 'curriculum']),
  ];
  for (const [code, profile, axis] of all) {
    if (!check(profile)) for (const e of check.errors ?? []) errors.push(`${code}: schema ${e.instancePath || '/'} ${e.message ?? ''}`);
    if (profile.id !== code) errors.push(`${code}: id ${profile.id} does not match its registry code`);
    if (profile.axis !== axis) errors.push(`${code}: axis ${profile.axis} registered as ${axis}`);
    for (const [key, entry] of Object.entries(profile.values)) {
      const def = definitionOf(key);
      if (!def) {
        errors.push(`${code}: unknown catalog key ${key}`);
        continue;
      }
      if (!isValidValue(def, entry.value)) errors.push(`${code}: ${key} value does not match ${def.value_type}`);
    }
  }
  return errors;
}
