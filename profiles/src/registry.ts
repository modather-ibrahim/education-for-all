// Typed, build-time registry of market and curriculum profiles.
// Every profile is a STATIC import: adding a country means adding a line here and passing the
// profile guard in CI. There is no runtime discovery or dynamic loading (lint rule `no-dynamic-import`).
import UAE from '../countries/UAE.json' with { type: 'json' };
import KSA from '../countries/KSA.json' with { type: 'json' };
import SD_INPERSON from '../countries/SD-INPERSON.json' with { type: 'json' };
import SD_ONLINE from '../countries/SD-ONLINE.json' with { type: 'json' };
import CUR_SD from '../curricula/SD.json' with { type: 'json' };
import CUR_UK from '../curricula/UK.json' with { type: 'json' };
import CUR_KSA_NATIONAL from '../curricula/KSA-NATIONAL.json' with { type: 'json' };

export type Basis = 'CONFIRMED' | 'RESEARCHED' | 'OWNER' | 'DESIGN' | 'ASSUMPTION';

export interface ProfileValue {
  readonly value: unknown;
  readonly basis: Basis;
  readonly verification?: string;
  readonly note?: string;
}

export interface ProfileDocument {
  readonly id: string;
  readonly axis: 'country' | 'curriculum';
  readonly version: string;
  readonly effective_from: string;
  readonly effective_to?: string | null;
  readonly status: 'draft' | 'synthetic-demo' | 'active' | 'retired';
  readonly name: { readonly ar: string; readonly en: string };
  readonly meta?: Readonly<Record<string, unknown>>;
  readonly values: Readonly<Record<string, ProfileValue>>;
}

export type CountryCode = 'UAE' | 'KSA' | 'SD-INPERSON' | 'SD-ONLINE';
export type CurriculumCode = 'SD' | 'UK' | 'KSA-NATIONAL';

/** Country adapter: the profile plus country-specific wiring known at build time. */
export interface CountryAdapter {
  readonly code: CountryCode;
  readonly profile: ProfileDocument;
  readonly currency: string;
  readonly cell: string;
}

const country = (code: CountryCode, profile: ProfileDocument): CountryAdapter => ({
  code,
  profile,
  currency: String(profile.meta?.['currency'] ?? ''),
  cell: String(profile.meta?.['cell'] ?? ''),
});

export const COUNTRIES: Readonly<Record<CountryCode, CountryAdapter>> = {
  UAE: country('UAE', UAE as ProfileDocument),
  KSA: country('KSA', KSA as ProfileDocument),
  'SD-INPERSON': country('SD-INPERSON', SD_INPERSON as ProfileDocument),
  'SD-ONLINE': country('SD-ONLINE', SD_ONLINE as ProfileDocument),
};

export const CURRICULA: Readonly<Record<CurriculumCode, ProfileDocument>> = {
  SD: CUR_SD as ProfileDocument,
  UK: CUR_UK as ProfileDocument,
  'KSA-NATIONAL': CUR_KSA_NATIONAL as ProfileDocument,
};

export function isCountryCode(value: string): value is CountryCode {
  return Object.prototype.hasOwnProperty.call(COUNTRIES, value);
}

export function isCurriculumCode(value: string): value is CurriculumCode {
  return Object.prototype.hasOwnProperty.call(CURRICULA, value);
}
