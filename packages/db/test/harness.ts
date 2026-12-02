import { sql } from 'drizzle-orm';
import { startPostgres, SYNTHETIC, TEST_ROLE_PASSWORDS, type TestDatabase } from '@pc/testkit';
import { newId } from '@pc/ports';
import { createDatabase, type Database } from '../src/index.js';
import { provisionDatabase, withRawClientForTests } from '../src/admin/index.js';

export interface Harness {
  pg: TestDatabase;
  urls: Record<'migrator' | 'app' | 'relay' | 'worker' | 'auth', string>;
  /** migrator_role database: still subject to FORCE RLS, used to provision synthetic tenants. */
  admin: Database;
  stop(): Promise<void>;
}

export async function startHarness(): Promise<Harness> {
  const pg = await startPostgres();
  const { urls } = await provisionDatabase(pg.superuserUrl, TEST_ROLE_PASSWORDS);
  const admin = createDatabase({ url: urls.migrator, max: 2 });
  for (const [code, tenantId] of [['tenant-a', SYNTHETIC.tenantA], ['tenant-b', SYNTHETIC.tenantB]] as const) {
    await admin.withTenant(tenantId, async (tx) => {
      await tx.execute(sql`insert into core_tenancy.tenants (tenant_id, code, name_ar, name_en, country_profile, region, created_by)
        values (${tenantId}, ${code}, ${'مستأجر اصطناعي ' + code}, ${'Synthetic ' + code}, 'UAE', 'uae-1', 'test')`);
    });
  }
  return {
    pg,
    urls,
    admin,
    async stop() {
      await admin.close();
      await pg.stop();
    },
  };
}

export async function insertSchool(db: Database, tenantId: string, nameAr: string, nameEn = 'School'): Promise<string> {
  const id = newId();
  await db.withTenant(tenantId, async (tx) => {
    await tx.execute(sql`insert into core_tenancy.schools (tenant_id, id, name_ar, name_en, curriculum_profile, created_by)
      values ((select app.require_tenant()), ${id}, ${nameAr}, ${nameEn}, 'SD', 'test')`);
  });
  return id;
}

/** Superuser-side inspection (bypasses RLS) used ONLY for assertions. */
export function inspect<T>(h: Harness, fn: Parameters<typeof withRawClientForTests<T>>[1]): Promise<T> {
  return withRawClientForTests(h.pg.superuserUrl, fn);
}
