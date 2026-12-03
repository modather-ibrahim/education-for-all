/**
 * Synthetic seed (ACTIVE-DECISIONS §1: synthetic data only before MS-08). Idempotent.
 *   node dist/seed.js   with PC_DB_URL_MIGRATOR, PC_DB_URL_AUTH, PC_AUTH_SECRET, PC_PUBLIC_URL,
 *                       PC_SEED_TENANT_ID, PC_SEED_EMAIL, PC_SEED_PASSWORD
 */
import { createDatabase, sql } from '@pc/db';
import type { AuthPort } from '@pc/ports';
import { BetterAuthAdapter } from './auth/better-auth.adapter.js';

export interface SeedInput {
  readonly migratorUrl: string;
  readonly auth: AuthPort;
  readonly tenantId: string;
  readonly tenantCode: string;
  readonly countryProfile: string;
  readonly school: { readonly id: string; readonly nameAr: string; readonly nameEn: string; readonly curriculum: string };
  readonly user: { readonly email: string; readonly password: string; readonly name: string; readonly role: string };
}

export async function seedSynthetic(input: SeedInput): Promise<{ userId: string }> {
  // Tenant provisioning is an operator action: migrator_role, still inside the tenant's RLS context.
  const admin = createDatabase({ url: input.migratorUrl, max: 1, applicationName: 'seed' });
  try {
    let userId: string;
    try {
      userId = await input.auth.createUserWithPassword(input.user);
    } catch {
      userId = '';
    }
    await admin.withTenant(input.tenantId, async (tx) => {
      await tx.execute(sql`insert into core_tenancy.tenants (tenant_id, code, subdomain, name_ar, name_en, country_profile, region, created_by)
        values (${input.tenantId}, ${input.tenantCode}, ${input.tenantCode}, ${'مدارس اصطناعية ' + input.tenantCode}, ${'Synthetic ' + input.tenantCode}, ${input.countryProfile}, 'local', 'seed')
        on conflict (tenant_id) do update set subdomain = excluded.subdomain`);
      await tx.execute(sql`insert into core_tenancy.tenant_directory (tenant_id, subdomain, country_profile, region)
        values (${input.tenantId}, ${input.tenantCode}, ${input.countryProfile}, 'local')
        on conflict (tenant_id) do update set subdomain = excluded.subdomain`);
      await tx.execute(sql`insert into core_tenancy.schools (tenant_id, id, name_ar, name_en, curriculum_profile, created_by)
        values (${input.tenantId}, ${input.school.id}, ${input.school.nameAr}, ${input.school.nameEn}, ${input.school.curriculum}, 'seed')
        on conflict do nothing`);
      if (userId) {
        await tx.execute(sql`insert into core_tenancy.memberships (tenant_id, id, user_id, role, school_id, created_by)
          values (${input.tenantId}, gen_random_uuid(), ${userId}, ${input.user.role}, ${input.school.id}, 'seed')
          on conflict (tenant_id, user_id, role) do update set school_id = excluded.school_id`);
      }
    });
    return { userId };
  } finally {
    await admin.close();
  }
}

if (process.argv[1]?.endsWith('seed.js')) {
  const env = (name: string) => {
    const v = process.env[name];
    if (!v) throw new Error(`missing ${name}`);
    return v;
  };
  const auth = new BetterAuthAdapter({ authDbUrl: env('PC_DB_URL_AUTH'), secret: env('PC_AUTH_SECRET'), publicUrl: env('PC_PUBLIC_URL'), secureCookies: false });
  await seedSynthetic({
    migratorUrl: env('PC_DB_URL_MIGRATOR'),
    auth,
    tenantId: env('PC_SEED_TENANT_ID'),
    tenantCode: process.env['PC_SEED_TENANT_CODE'] ?? 'demo',
    countryProfile: process.env['PC_SEED_COUNTRY'] ?? 'UAE',
    school: {
      id: process.env['PC_SEED_SCHOOL_ID'] ?? '0190f5a0-0000-7000-8000-0000000005c1',
      nameAr: 'مدرسة النيل الاصطناعية',
      nameEn: 'Nile Synthetic School',
      curriculum: process.env['PC_SEED_CURRICULUM'] ?? 'SD',
    },
    user: { email: env('PC_SEED_EMAIL'), password: env('PC_SEED_PASSWORD'), name: 'Synthetic Admin', role: 'school_admin' },
  });
  await auth.close();
  console.log('seed: synthetic tenant, school and admin ready');
}
