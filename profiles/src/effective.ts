import { catalogKeys, resolveKey, type LayerValues, type Resolution, type ResolveOptions } from '@pc/flags-catalog';
import { COUNTRIES, CURRICULA, type CountryCode, type CurriculumCode, type ProfileDocument } from './registry.js';

export function profileLayer(profile: ProfileDocument): LayerValues {
  return {
    layer: profile.axis,
    source: `${profile.axis}:${profile.id}@${profile.version}`,
    values: Object.fromEntries(Object.entries(profile.values).map(([k, v]) => [k, v.value])),
  };
}

export interface SchoolContext {
  readonly country: CountryCode;
  readonly curriculum: CurriculumCode;
  /** Tenant-layer values (contract/package), e.g. from core_config.settings where layer = 'tenant'. */
  readonly tenant?: Readonly<Record<string, unknown>>;
  /** School-layer values, e.g. from core_config.settings where layer = 'school'. */
  readonly school?: Readonly<Record<string, unknown>>;
}

export class CurriculumNotPermittedError extends Error {
  constructor(readonly country: CountryCode, readonly curriculum: CurriculumCode) {
    super(`curriculum ${curriculum} is not permitted by country profile ${country}`);
    this.name = 'CurriculumNotPermittedError';
  }
}

/** The ordered layers for one school: country ← curriculum ← tenant ← school (owner-fixed precedence). */
export function layersFor(ctx: SchoolContext): LayerValues[] {
  const layers: LayerValues[] = [profileLayer(COUNTRIES[ctx.country].profile), profileLayer(CURRICULA[ctx.curriculum])];
  if (ctx.tenant) layers.push({ layer: 'tenant', source: 'tenant', values: ctx.tenant });
  if (ctx.school) layers.push({ layer: 'school', source: 'school', values: ctx.school });
  return layers;
}

/**
 * Effective settings for a school. The country is the compliance axis and the curriculum the academic
 * axis (T139 §6.1); a curriculum not allowed by the country is refused outright.
 */
export function effectiveSettings(ctx: SchoolContext, keys: readonly string[] = catalogKeys(), options?: ResolveOptions): Map<string, Resolution> {
  const allowed = resolveKey('curriculum.profile', [profileLayer(COUNTRIES[ctx.country].profile)]).value;
  if (!Array.isArray(allowed) || !allowed.includes(ctx.curriculum)) throw new CurriculumNotPermittedError(ctx.country, ctx.curriculum);
  const layers = layersFor(ctx);
  return new Map(keys.map((k) => [k, resolveKey(k, layers, options)]));
}
