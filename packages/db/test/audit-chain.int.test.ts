import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { newId } from '@pc/ports';
import { startPostgres, SYNTHETIC, TEST_ROLE_PASSWORDS, type TestDatabase } from '@pc/testkit';
import { createDatabase, sqlState, verifyAuditChain, type Database } from '../src/index.js';
import {
  bootstrapCluster,
  checkDatabaseSecurity,
  MIGRATIONS_FOLDER,
  provisionDatabase,
  provisionTenant,
  ROLES,
  runMigrations,
  TenantRegionNotPermittedError,
  withRawClientForTests,
} from '../src/admin/index.js';

let pgDb: TestDatabase;
let urls: Record<'migrator' | 'app' | 'relay' | 'worker' | 'auth', string>;
let app: Database;
let migrator: Database;

beforeAll(async () => {
  pgDb = await startPostgres();
  ({ urls } = await provisionDatabase(pgDb.superuserUrl, TEST_ROLE_PASSWORDS));
  app = createDatabase({ url: urls.app, max: 5 });
  migrator = createDatabase({ url: urls.migrator, max: 2 });

  for (const [code, tenantId] of [
    ['tenant-a', SYNTHETIC.tenantA],
    ['tenant-b', SYNTHETIC.tenantB],
  ] as const) {
    await migrator.withTenant(tenantId, async (tx) => {
      await tx.execute(sql`
        insert into core_tenancy.tenants (tenant_id, code, name_ar, name_en, country_profile, region, created_by)
        values (${tenantId}, ${code}, ${'مستأجر اصطناعي ' + code}, ${'Synthetic ' + code}, 'UAE', 'me-dubai-1', 'test')
      `);
    });
  }
});

afterAll(async () => {
  await app?.close();
  await migrator?.close();
  await pgDb?.stop();
});

describe('MS-01 Slice 2: Hash-Chained Audit Log & Tenant Provisioning (FS-TEN-01)', () => {
  it('assigns gapless per-tenant seq and linked prev_hash -> row_hash on sequential inserts, and verifyAuditChain succeeds', async () => {
    for (let i = 1; i <= 3; i++) {
      await app.withTenant(SYNTHETIC.tenantA, async (tx) => {
        await tx.execute(sql`
          insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
          values ((select app.require_tenant()), ${newId()}, 'usr-admin-a', ${'test.seq.' + i}, 'res-1', ${JSON.stringify({ step: i })}::jsonb)
        `);
      });
    }

    const result = await app.withTenant(SYNTHETIC.tenantA, async (tx) => {
      const rows = (
        await tx.execute<{ seq: string; prev_hash: string; row_hash: string }>(sql`
          select seq::text as seq, prev_hash, row_hash
          from core_audit.audit_log
          order by seq asc
        `)
      ).rows;
      expect(rows).toHaveLength(3);
      expect(Number(rows[0]!.seq)).toBe(1);
      expect(Number(rows[1]!.seq)).toBe(2);
      expect(Number(rows[2]!.seq)).toBe(3);
      expect(rows[0]!.prev_hash).toBe('GENESIS');
      expect(rows[1]!.prev_hash).toBe(rows[0]!.row_hash);
      expect(rows[2]!.prev_hash).toBe(rows[1]!.row_hash);

      return verifyAuditChain(tx);
    });

    expect(result).toMatchObject({ valid: true, count: 3, lastSeq: 3 });
  });

  it('serializes concurrent Promise.all inserts per tenant without duplicate seq and preserves valid chain', async () => {
    await Promise.all(
      [1, 2, 3, 4, 5].map((n) =>
        app.withTenant(SYNTHETIC.tenantB, async (tx) => {
          await tx.execute(sql`
            insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
            values ((select app.require_tenant()), ${newId()}, 'usr-admin-b', 'test.concurrent', ${'subj-' + n}, ${JSON.stringify({ n })}::jsonb)
          `);
        }),
      ),
    );

    const verification = await app.withTenant(SYNTHETIC.tenantB, async (tx) => {
      const seqs = (
        await tx.execute<{ seq: string }>(sql`select seq::text as seq from core_audit.audit_log order by seq asc`)
      ).rows.map((r) => Number(r.seq));
      expect(seqs).toEqual([1, 2, 3, 4, 5]);
      return verifyAuditChain(tx);
    });

    expect(verification).toMatchObject({ valid: true, count: 5, lastSeq: 5 });
  });

  it('blocks UPDATE and DELETE on core_audit.audit_log with SQLSTATE PT409 (append-only trigger)', async () => {
    const updAttempt = migrator.withTenant(SYNTHETIC.tenantA, (tx) =>
      tx.execute(sql`update core_audit.audit_log set action = 'mutated'`),
    );
    await expect(updAttempt).rejects.toSatisfy((err: unknown) => {
      const e = err as { cause?: unknown };
      return sqlState(e.cause ?? e) === 'PT409';
    });

    const delAttempt = migrator.withTenant(SYNTHETIC.tenantA, (tx) =>
      tx.execute(sql`delete from core_audit.audit_log`),
    );
    await expect(delAttempt).rejects.toSatisfy((err: unknown) => {
      const e = err as { cause?: unknown };
      return sqlState(e.cause ?? e) === 'PT409';
    });
  });

  it('detects tampering via verifyAuditChain(tx) with brokenAtSeq: 2', async () => {
    await withRawClientForTests(pgDb.superuserUrl, async (c) => {
      await c.query('alter table core_audit.audit_log disable trigger audit_log_append_only');
      try {
        await c.query(
          `update core_audit.audit_log set data = '{"tampered":true}'::jsonb where tenant_id = $1 and seq = 2`,
          [SYNTHETIC.tenantA],
        );
      } finally {
        await c.query('alter table core_audit.audit_log enable trigger audit_log_append_only');
      }
    });

    const tampered = await app.withTenant(SYNTHETIC.tenantA, (tx) => verifyAuditChain(tx));
    expect(tampered).toMatchObject({ valid: false, brokenAtSeq: 2 });
  });

  it('provisionTenant (FS-TEN-01) creates tenant, PII-free tenant_directory, school, membership, outbox event, and audit row', async () => {
    const uaeTenantId = newId();
    const schoolId = newId();
    const adminUserId = 'usr-alnoor-admin-01';

    await provisionTenant({
      migratorUrl: urls.migrator,
      tenantId: uaeTenantId,
      code: 'alnoor-test',
      subdomain: 'alnoor-test',
      nameAr: 'مدرسة النور الاصطناعية',
      nameEn: 'Al Noor Synthetic School',
      countryProfile: 'UAE',
      region: 'me-dubai-1',
      school: {
        id: schoolId,
        nameAr: 'مدرسة النور - الفرع الرئيسي',
        nameEn: 'Al Noor - Main Campus',
        curriculumProfile: 'UAE',
      },
      adminUserId,
    });

    await withRawClientForTests(pgDb.superuserUrl, async (c) => {
      const dirCols = (
        await c.query<{ column_name: string }>(
          `select column_name from information_schema.columns where table_schema = 'core_tenancy' and table_name = 'tenant_directory'`,
        )
      ).rows.map((r) => r.column_name);
      expect(dirCols.length).toBeGreaterThan(0);
      for (const col of dirCols) {
        expect(col).not.toMatch(/email|phone|mobile|full_name|person_id|user_id|national_id|passport|address/i);
      }

      const dirRow = await c.query<{ tenant_id: string; subdomain: string }>(
        `select tenant_id, subdomain from core_tenancy.tenant_directory where subdomain = 'alnoor-test'`,
      );
      expect(dirRow.rows).toHaveLength(1);
      expect(dirRow.rows[0]!.tenant_id).toBe(uaeTenantId);

      const outbox = await c.query<{ topic: string }>(
        `select topic from platform_events.outbox where tenant_id = $1 and topic = 'tenant.module_enabled'`,
        [uaeTenantId],
      );
      expect(outbox.rows.length).toBeGreaterThanOrEqual(1);
    });

    const verified = await app.withTenant(uaeTenantId, async (tx) => {
      const tenantRow = await tx.execute<{ country_profile: string; region: string }>(
        sql`select country_profile, region from core_tenancy.tenants where tenant_id = ${uaeTenantId}`,
      );
      expect(tenantRow.rows[0]).toEqual({ country_profile: 'UAE', region: 'me-dubai-1' });

      const schoolRows = await tx.execute<{ id: string }>(
        sql`select id from core_tenancy.schools where id = ${schoolId}`,
      );
      expect(schoolRows.rows).toHaveLength(1);

      const memberRows = await tx.execute<{ user_id: string }>(
        sql`select user_id from core_tenancy.memberships where user_id = ${adminUserId}`,
      );
      expect(memberRows.rows).toHaveLength(1);

      return verifyAuditChain(tx);
    });

    expect(verified).toMatchObject({ valid: true });
    expect(verified.count).toBeGreaterThanOrEqual(1);
  });

  it('provisionTenant rejects invalid country/region residency pairs and allows SD profiles in permitted hosted regions', async () => {
    await expect(
      provisionTenant({
        migratorUrl: urls.migrator,
        tenantId: newId(),
        code: 'bad-uae-eu',
        subdomain: 'bad-uae-eu',
        nameAr: 'اختبار',
        nameEn: 'Bad UAE EU',
        countryProfile: 'UAE',
        region: 'eu-frankfurt-1',
        school: { id: newId(), nameAr: 'فرع', nameEn: 'Campus', curriculumProfile: 'UAE' },
        adminUserId: 'usr-bad-1',
      }),
    ).rejects.toBeInstanceOf(TenantRegionNotPermittedError);

    await expect(
      provisionTenant({
        migratorUrl: urls.migrator,
        tenantId: newId(),
        code: 'bad-ksa-dubai',
        subdomain: 'bad-ksa-dubai',
        nameAr: 'اختبار',
        nameEn: 'Bad KSA Dubai',
        countryProfile: 'KSA',
        region: 'me-dubai-1',
        school: { id: newId(), nameAr: 'فرع', nameEn: 'Campus', curriculumProfile: 'KSA-NATIONAL' },
        adminUserId: 'usr-bad-2',
      }),
    ).rejects.toBeInstanceOf(TenantRegionNotPermittedError);

    await expect(
      provisionTenant({
        migratorUrl: urls.migrator,
        tenantId: newId(),
        code: 'sd-inperson-dubai',
        subdomain: 'sd-inperson-dubai',
        nameAr: 'مدرسة الخرطوم الاصطناعية',
        nameEn: 'Khartoum Synthetic School',
        countryProfile: 'SD-INPERSON',
        region: 'me-dubai-1',
        school: { id: newId(), nameAr: 'الفرع الأول', nameEn: 'Campus One', curriculumProfile: 'SD' },
        adminUserId: 'usr-sd-1',
      }),
    ).resolves.toBeDefined();

    await expect(
      provisionTenant({
        migratorUrl: urls.migrator,
        tenantId: newId(),
        code: 'sd-online-riyadh',
        subdomain: 'sd-online-riyadh',
        nameAr: 'مدرسة السودان الأونلاين',
        nameEn: 'Sudan Online Synthetic',
        countryProfile: 'SD-ONLINE',
        region: 'me-riyadh-1',
        school: { id: newId(), nameAr: 'الفرع الإلكتروني', nameEn: 'Online Campus', curriculumProfile: 'SD' },
        adminUserId: 'usr-sd-2',
      }),
    ).resolves.toBeDefined();
  });

  it('passes checkDatabaseSecurity(urls.migrator) with zero violations after MS-01 S2 migration', async () => {
    expect(await checkDatabaseSecurity(urls.migrator)).toEqual([]);
  });

  it('S2-B3 / M-1 / M-2: upgrades a non-empty 0003 database with existing audit rows cleanly to 0004 and blocks app_role updates on audit_chain_heads', async () => {
    const upgradePg = await startPostgres();
    const tmpMigrations = mkdtempSync(join(tmpdir(), 'pc-migr-0003-'));
    let upgradeMigrator: Database | undefined;
    let upgradeApp: Database | undefined;

    try {
      const database = new URL(upgradePg.superuserUrl).pathname.slice(1);
      await bootstrapCluster(upgradePg.superuserUrl, database, TEST_ROLE_PASSWORDS);
      const roleUrl = (role: string, pw: string) => {
        const u = new URL(upgradePg.superuserUrl);
        u.username = role;
        u.password = pw;
        return u.toString();
      };
      const migratorUrl = roleUrl(ROLES.migrator, TEST_ROLE_PASSWORDS.migrator);
      const appUrl = roleUrl(ROLES.app, TEST_ROLE_PASSWORDS.app);

      // Copy ONLY 0000..0003 migrations + trimmed journal to simulate an existing deployment before 0004.
      mkdirSync(join(tmpMigrations, 'meta'), { recursive: true });
      const journalRaw = JSON.parse(readFileSync(join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8')) as {
        version: string;
        dialect: string;
        entries: Array<{ tag: string }>;
      };
      const pre0004Entries = journalRaw.entries.filter((e) => !e.tag.startsWith('0004_'));
      for (const entry of pre0004Entries) {
        copyFileSync(join(MIGRATIONS_FOLDER, `${entry.tag}.sql`), join(tmpMigrations, `${entry.tag}.sql`));
      }
      writeFileSync(join(tmpMigrations, 'meta', '_journal.json'), JSON.stringify({ ...journalRaw, entries: pre0004Entries }));

      const pool0003 = new pg.Pool({ connectionString: migratorUrl, max: 1 });
      try {
        await migrate(drizzle(pool0003), { migrationsFolder: tmpMigrations, migrationsSchema: 'drizzle' });
      } finally {
        await pool0003.end();
      }

      upgradeMigrator = createDatabase({ url: migratorUrl, max: 2 });
      upgradeApp = createDatabase({ url: appUrl, max: 2 });

      for (const [code, tenantId] of [
        ['upg-a', SYNTHETIC.tenantA],
        ['upg-b', SYNTHETIC.tenantB],
      ] as const) {
        await upgradeMigrator.withTenant(tenantId, async (tx) => {
          await tx.execute(sql`
            insert into core_tenancy.tenants (tenant_id, code, name_ar, name_en, country_profile, region, created_by)
            values (${tenantId}, ${code}, 'ترقية', 'Upgrade Tenant', 'UAE', 'me-dubai-1', 'test')
          `);
        });
      }

      // Insert 2 existing audit_log rows per tenant BEFORE upgrading to 0004 (including '|' and Arabic to cover M-2).
      for (const tenantId of [SYNTHETIC.tenantA, SYNTHETIC.tenantB]) {
        await upgradeApp.withTenant(tenantId, async (tx) => {
          await tx.execute(sql`
            insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
            values ((select app.require_tenant()), ${newId()}, 'actor|one', 'pre.upgrade.first', 'subj|أول', '{"pipe":"a|b"}'::jsonb)
          `);
          await tx.execute(sql`
            insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
            values ((select app.require_tenant()), ${newId()}, 'actor-two', 'pre.upgrade.second', 'subj-2', '{"n":2}'::jsonb)
          `);
        });
      }

      // Apply 0004 on the non-empty database: must succeed without 23505 duplicate key on (tenant_id, seq).
      await runMigrations(migratorUrl);

      for (const tenantId of [SYNTHETIC.tenantA, SYNTHETIC.tenantB]) {
        const res = await upgradeApp.withTenant(tenantId, (tx) => verifyAuditChain(tx));
        expect(res).toMatchObject({ valid: true, count: 2, lastSeq: 2, brokenAtSeq: null });
      }

      // Appending new rows as app_role after upgrade succeeds via SECURITY DEFINER trigger and maintains chain.
      await upgradeApp.withTenant(SYNTHETIC.tenantA, async (tx) => {
        await tx.execute(sql`
          insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
          values ((select app.require_tenant()), ${newId()}, 'post|actor', 'post.upgrade.third', 'subj-3', '{"step":3}'::jsonb)
        `);
        const verified = await verifyAuditChain(tx);
        expect(verified).toMatchObject({ valid: true, count: 3, lastSeq: 3, brokenAtSeq: null });
      });

      // M-1: app_role must NOT be able to mutate core_audit.audit_chain_heads directly.
      const headTamper = upgradeApp.withTenant(SYNTHETIC.tenantA, (tx) =>
        tx.execute(sql`update core_audit.audit_chain_heads set last_seq = 0`),
      );
      await expect(headTamper).rejects.toSatisfy((err: unknown) => {
        const e = err as { cause?: unknown };
        return sqlState(e.cause ?? e) === '42501';
      });

      expect(await checkDatabaseSecurity(migratorUrl)).toEqual([]);
    } finally {
      await upgradeApp?.close();
      await upgradeMigrator?.close();
      rmSync(tmpMigrations, { recursive: true, force: true });
      await upgradePg.stop();
    }
  });
});
