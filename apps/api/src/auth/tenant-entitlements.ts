import { sql, type TenantTx } from '@pc/db';
import { resolveKey, type LayerValues } from '@pc/flags-catalog';
import { COUNTRIES, isCountryCode, profileLayer } from '@pc/profiles';

export interface TenantPolicyContext {
  readonly enabledModules: readonly string[];
  readonly entitlements: readonly string[];
  readonly killSwitches: readonly string[];
}

const CORE_MODULES = [
  'tenancy',
  'iam',
  'authz',
  'config',
  'trust',
  'notify',
  'reports',
  'calendar',
  'workflow',
  'academic',
  'attendance',
  'family',
  'govx',
  'inspection',
  'wellbeing',
  'hub',
  'ai',
] as const;

const GATED_MODULES: readonly { readonly module: string; readonly flagKey: string }[] = [
  { module: 'admissions', flagKey: 'module.admissions' },
  { module: 'finance', flagKey: 'module.finance' },
  { module: 'transport', flagKey: 'module.transport' },
];

/**
 * Loads tenant entitlements and active kill switches inside the current tenant transaction (`H4`).
 * Fails closed: only modules enabled by country+tenant profile and not killed are active.
 */
export async function loadTenantPolicyContext(tx: TenantTx): Promise<TenantPolicyContext> {
  const countryRow = (await tx.execute<{ country_profile: string }>(sql`select country_profile from core_tenancy.tenants`)).rows[0];
  const settingRows = (
    await tx.execute<{ key: string; value: unknown }>(sql`select key, value from core_config.settings where layer = 'tenant'`)
  ).rows;
  const tenantValues = Object.fromEntries(settingRows.map((r) => [r.key, r.value]));

  const layers: LayerValues[] = [];
  if (countryRow?.country_profile && isCountryCode(countryRow.country_profile)) {
    layers.push(profileLayer(COUNTRIES[countryRow.country_profile].profile));
  }
  layers.push({ layer: 'tenant', source: 'tenant', values: tenantValues });

  const killSwitches: string[] = [];
  for (const row of settingRows) {
    if (row.key.startsWith('ops.kill.') && row.value === true) {
      killSwitches.push(row.key.slice('ops.kill.'.length));
    }
  }
  const killSet = new Set(killSwitches);

  const enabledModules: string[] = CORE_MODULES.filter((m) => !killSet.has(m));
  for (const gated of GATED_MODULES) {
    if (killSet.has(gated.module)) continue;
    if (resolveKey(gated.flagKey, layers).value === true) {
      enabledModules.push(gated.module);
    }
  }

  return {
    enabledModules,
    entitlements: enabledModules,
    killSwitches,
  };
}
