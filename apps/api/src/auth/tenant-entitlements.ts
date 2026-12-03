import { sql, type TenantTx } from '@pc/db';
import { resolveKey, type LayerValues } from '@pc/flags-catalog';
import { COUNTRIES, isCountryCode, profileLayer } from '@pc/profiles';

export interface TenantPolicyContext {
  readonly enabledModules: readonly string[];
  readonly entitlements: readonly string[];
  readonly killSwitches: readonly string[];
  readonly mfaRequiredRoleCategories: readonly string[];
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
  'hub',
] as const;

const GATED_MODULES: readonly { readonly module: string; readonly flagKey: string }[] = [
  { module: 'admissions', flagKey: 'module.admissions' },
  { module: 'finance', flagKey: 'module.finance' },
  { module: 'transport', flagKey: 'module.transport' },
  { module: 'wellbeing', flagKey: 'module.behaviour' },
  { module: 'ai', flagKey: 'ai.platform.enabled' },
];

const DEFAULT_MFA_CATEGORIES = ['administration', 'finance', 'safeguarding', 'clinic'] as const;

/**
 * Loads tenant entitlements, active kill switches, and MFA compliance categories inside the current
 * tenant transaction (`H4`). Fails closed: gated modules (finance, admissions, transport, wellbeing, ai,
 * inspection) require explicit country/tenant enablement and zero active kill switches.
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

  if (!killSet.has('inspection')) {
    const hasInspectionFramework = settingRows.some(
      (r) => r.key.startsWith('module.inspection.') && resolveKey(r.key, layers).value === true,
    );
    if (hasInspectionFramework) enabledModules.push('inspection');
  }

  const resolvedMfaRoles = resolveKey('auth.mfa.required_roles', layers).value;
  const mfaRequiredRoleCategories = Array.isArray(resolvedMfaRoles)
    ? resolvedMfaRoles.filter((v): v is string => typeof v === 'string')
    : [...DEFAULT_MFA_CATEGORIES];

  return {
    enabledModules,
    entitlements: enabledModules,
    killSwitches,
    mfaRequiredRoleCategories,
  };
}
