import { sql } from 'drizzle-orm';
import { newId } from '@pc/ports';
import { createDatabase } from '../client.js';

export type SupportedCountryProfile = 'UAE' | 'KSA' | 'SD-INPERSON' | 'SD-ONLINE';

const ALLOWED_REGIONS_BY_COUNTRY: Readonly<Record<SupportedCountryProfile, readonly string[]>> = {
  UAE: ['me-dubai-1', 'local'],
  KSA: ['me-riyadh-1', 'local'],
  'SD-INPERSON': ['me-dubai-1', 'me-riyadh-1', 'local'],
  'SD-ONLINE': ['me-dubai-1', 'me-riyadh-1', 'local'],
};

export class TenantRegionNotPermittedError extends Error {
  readonly code = 'tenant.region_not_permitted';
  constructor(
    readonly countryProfile: string,
    readonly region: string,
  ) {
    super(`region "${region}" is not permitted for country profile "${countryProfile}"`);
    this.name = 'TenantRegionNotPermittedError';
  }
}

export interface ProvisionTenantInput {
  readonly migratorUrl: string;
  readonly tenantId: string;
  readonly code: string;
  readonly subdomain: string;
  readonly nameAr: string;
  readonly nameEn: string;
  readonly countryProfile: SupportedCountryProfile;
  readonly region: string;
  readonly school: {
    readonly id: string;
    readonly nameAr: string;
    readonly nameEn: string;
    readonly curriculumProfile: string;
  };
  readonly adminUserId: string;
  readonly modules?: readonly string[];
}

export interface ProvisionTenantResult {
  readonly tenantId: string;
  readonly subdomain: string;
  readonly schoolId: string;
}

/**
 * Operator tenant onboarding (`FS-TEN-01`): validates country-to-region residency, creates the
 * tenant + PII-free `tenant_directory` entry + initial school + initial admin membership, writes
 * a hash-chained audit record, and emits `tenant.module_enabled` on the transactional outbox.
 */
export async function provisionTenant(input: ProvisionTenantInput): Promise<ProvisionTenantResult> {
  const allowed = ALLOWED_REGIONS_BY_COUNTRY[input.countryProfile];
  if (!allowed || !allowed.includes(input.region)) {
    throw new TenantRegionNotPermittedError(input.countryProfile, input.region);
  }

  const adminDb = createDatabase({ url: input.migratorUrl, max: 1, applicationName: 'provision-tenant' });
  try {
    await adminDb.withTenant(input.tenantId, async (tx, scope) => {
      await tx.execute(sql`
        insert into core_tenancy.tenants (tenant_id, code, subdomain, name_ar, name_en, country_profile, region, created_by)
        values (${input.tenantId}, ${input.code}, ${input.subdomain}, ${input.nameAr}, ${input.nameEn},
                ${input.countryProfile}, ${input.region}, 'system.provision')
      `);

      await tx.execute(sql`
        insert into core_tenancy.tenant_directory (tenant_id, subdomain, country_profile, region)
        values (${input.tenantId}, ${input.subdomain}, ${input.countryProfile}, ${input.region})
      `);

      await tx.execute(sql`
        insert into core_tenancy.schools (tenant_id, id, name_ar, name_en, curriculum_profile, created_by)
        values ((select app.require_tenant()), ${input.school.id}, ${input.school.nameAr}, ${input.school.nameEn},
                ${input.school.curriculumProfile}, 'system.provision')
      `);

      await tx.execute(sql`
        insert into core_tenancy.memberships (tenant_id, id, user_id, role, school_id, status, created_by)
        values ((select app.require_tenant()), ${newId()}, ${input.adminUserId}, 'school_admin',
                ${input.school.id}, 'active', 'system.provision')
      `);

      const auditData = JSON.stringify({
        countryProfile: input.countryProfile,
        region: input.region,
        subdomain: input.subdomain,
        schoolId: input.school.id,
      });
      await tx.execute(sql`
        insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
        values ((select app.require_tenant()), ${newId()}, 'system.provision', 'tenant.provisioned',
                ${input.tenantId}, ${auditData}::jsonb)
      `);

      const modules = input.modules ?? [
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
      ];
      scope.emit({
        topic: 'tenant.module_enabled',
        aggregateType: 'tenant',
        aggregateId: input.tenantId,
        payload: {
          tenantId: input.tenantId,
          countryProfile: input.countryProfile,
          region: input.region,
          modules,
        },
      });
    });

    return {
      tenantId: input.tenantId,
      subdomain: input.subdomain,
      schoolId: input.school.id,
    };
  } finally {
    await adminDb.close();
  }
}
