import { definitionOf } from './catalog.js';
import { PRECEDENCE, type Definition, type LayerValues, type Resolution, type ResolutionStep } from './types.js';

/** Validates a layer value against the key's declared type. */
export function isValidValue(def: Definition, value: unknown): boolean {
  switch (def.value_type) {
    case 'boolean':
      return typeof value === 'boolean';
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'enum':
      return typeof value === 'string' && (def.enum ?? []).includes(value);
    case 'string_list':
      return Array.isArray(value) && value.every((v) => typeof v === 'string');
    case 'json':
      return value !== undefined;
  }
}

/** Orders booleans false < true and integers numerically; null means "unbounded" (no base yet). */
function compare(a: unknown, b: unknown): number {
  const n = (v: unknown) => (typeof v === 'boolean' ? (v ? 1 : 0) : (v as number));
  return n(a) - n(b);
}

export interface ResolveOptions {
  /** Active operator kill switches `ops.kill.<key>`: force a boolean key to false, above every layer. */
  readonly killSwitches?: ReadonlySet<string>;
}

/**
 * Effective value of one key across layers (T139 §1.1, owner-fixed precedence
 * platform → country → curriculum → tenant → school):
 *
 * - Layers AT OR ABOVE `owner_layer` are authoritative: the nearest one that sets a value wins (the base).
 * - Layers BELOW `owner_layer` may only tighten, by `merge`:
 *     locked / override → refused;
 *     min / max         → accepted only in the stricter `direction`, otherwise refused;
 *     intersection      → allow-list: result = request ∩ allowed; items not allowed are EXCLUDED and reported;
 *     union             → required set: lower layers may add requirements, never remove them.
 * - An active `ops.kill.<key>` forces false and beats every layer (T139 §1.1 `ops`).
 */
export function resolveKey(key: string, layers: readonly LayerValues[], options: ResolveOptions = {}): Resolution {
  const def = definitionOf(key);
  if (!def) throw new Error(`unknown setting key: ${key}`);
  const ownerIdx = PRECEDENCE.indexOf(def.owner_layer);
  const ordered = [...layers].sort((a, b) => PRECEDENCE.indexOf(a.layer) - PRECEDENCE.indexOf(b.layer));

  let current: unknown = def.default;
  const trace: ResolutionStep[] = [{ layer: 'platform', source: 'catalog', value: def.default, outcome: 'default' }];

  for (const layer of ordered) {
    if (!Object.prototype.hasOwnProperty.call(layer.values, key)) continue;
    const value = layer.values[key];
    const step = (outcome: ResolutionStep['outcome'], reason?: string, excluded?: string[]) =>
      trace.push({ layer: layer.layer, source: layer.source, value, outcome, ...(reason ? { reason } : {}), ...(excluded ? { excluded } : {}) });

    if (!isValidValue(def, value)) {
      step('invalid', `value does not match type ${def.value_type}`);
      continue;
    }
    const idx = PRECEDENCE.indexOf(layer.layer);
    if (idx <= ownerIdx) {
      current = value;
      step('applied');
      continue;
    }
    switch (def.merge) {
      case 'locked':
        step('rejected', `locked by ${def.owner_layer}`);
        break;
      case 'override':
        step('rejected', `below owner layer ${def.owner_layer}`);
        break;
      case 'min':
      case 'max': {
        const stricter = current === null || current === undefined || (def.merge === 'min' ? compare(value, current) <= 0 : compare(value, current) >= 0);
        if (stricter) {
          current = value;
          step('tightened');
        } else {
          step('rejected', `would loosen (${def.direction ?? def.merge}) the ${def.owner_layer} value`);
        }
        break;
      }
      case 'intersection': {
        const allowed = Array.isArray(current) ? (current as string[]) : [];
        const requested = value as string[];
        const excluded = requested.filter((item) => !allowed.includes(item));
        current = allowed.filter((item) => requested.includes(item));
        step('tightened', excluded.length ? `not permitted by ${def.owner_layer}` : undefined, excluded.length ? excluded : undefined);
        break;
      }
      case 'union': {
        const base = Array.isArray(current) ? (current as string[]) : [];
        current = [...base, ...(value as string[]).filter((item) => !base.includes(item))];
        step('tightened');
        break;
      }
    }
  }

  if (options.killSwitches?.has(`ops.kill.${key}`) && def.value_type === 'boolean') {
    current = false;
    trace.push({ layer: 'ops', source: `ops.kill.${key}`, value: false, outcome: 'ops_kill', reason: 'operator kill switch' });
  }

  return { key, value: current, kind: def.kind, merge: def.merge, ownerLayer: def.owner_layer, trace };
}

/** Effective values for many keys. */
export function resolveMany(keys: readonly string[], layers: readonly LayerValues[], options?: ResolveOptions): Map<string, Resolution> {
  return new Map(keys.map((k) => [k, resolveKey(k, layers, options)]));
}

/** All items any layer asked for but did not get, with the reason: the audit view of "why not?". */
export function exclusions(resolution: Resolution): Array<{ layer: string; source: string; items: readonly unknown[]; reason: string }> {
  return resolution.trace
    .filter((s) => s.outcome === 'rejected' || s.outcome === 'invalid' || (s.excluded?.length ?? 0) > 0)
    .map((s) => ({ layer: s.layer, source: s.source, items: s.excluded ?? [s.value], reason: s.reason ?? s.outcome }));
}
