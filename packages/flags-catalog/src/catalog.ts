import catalogJson from '../catalog/catalog.json' with { type: 'json' };
import type { Catalog, Definition, FamilyDefinition, KeyDefinition } from './types.js';

/** The catalog, compiled into the build from catalog/catalog.json (the single source of truth). */
export const CATALOG = catalogJson as unknown as Catalog;

const byKey = new Map<string, KeyDefinition>(CATALOG.keys.map((k) => [k.key, k]));
const familyMatchers = CATALOG.families.map((f) => ({ family: f, re: familyRegExp(f) }));

export function familyRegExp(family: Pick<FamilyDefinition, 'pattern'>): RegExp {
  const [before, after] = family.pattern.split(/<[a-z_]+>/) as [string, string];
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${esc(before)}([a-z0-9_]+)${esc(after)}$`);
}

/** Concrete key first, then a star family whose pattern matches (e.g. `channels.whatsapp`). */
export function definitionOf(key: string): (Definition & { key: string }) | undefined {
  const concrete = byKey.get(key);
  if (concrete) return concrete;
  for (const { family, re } of familyMatchers) {
    if (re.test(key)) return { ...family, key };
  }
  return undefined;
}

export function catalogKeys(): readonly string[] {
  return CATALOG.keys.map((k) => k.key);
}
