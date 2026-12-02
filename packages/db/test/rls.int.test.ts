import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { SYNTHETIC } from '@pc/testkit';
import { createDatabase, isTenantContextError, sqlState, TenantContextError, type Database } from '../src/index.js';
import { checkDatabaseSecurity, withRawClientForTests } from '../src/admin/index.js';
import { inspect, insertSchool, startHarness, type Harness } from './harness.js';

let h: Harness;
let app: Database;

beforeAll(async () => {
  h = await startHarness();
  app = createDatabase({ url: h.urls.app, max: 1 }); // max 1: every transaction reuses ONE physical connection
});
afterAll(async () => {
  await app?.close();
  await h?.stop();
});

describe('tenant context guard (MS-00 §1)', () => {
  it('fails explicitly when the tenant context is missing, even on an EMPTY table', async () => {
    const count = await inspect(h, async (c) => (await c.query('select count(*)::int as n from core_config.settings')).rows[0].n);
    expect(count).toBe(0); // the table really is empty

    for (const missing of ['', undefined, null] as unknown[]) {
      const attempt = app.withTenant(missing as string, async (tx) => tx.execute(sql`select * from core_config.settings`));
      await expect(attempt).rejects.toBeInstanceOf(TenantContextError);
      // The rejection comes from the database guard app.require_tenant() (SQLSTATE PT401), not from JS.
      await attempt.catch((e: unknown) => expect(sqlState((e as Error).cause)).toBe('PT401'));
    }
  });

  it('documents why the explicit guard exists: the policy alone is plan-dependent on empty tables', async () => {
    await withRawClientForTests(h.urls.app, async (c) => {
      // With a sequential scan of an empty table, PostgreSQL never evaluates the policy InitPlan:
      // zero rows, NO error. (With an index scan it would raise: behaviour depends on the plan.)
      await c.query('set enable_indexscan = off');
      await c.query('set enable_bitmapscan = off');
      await expect(c.query('select * from core_config.settings')).resolves.toMatchObject({ rowCount: 0 });
      // The explicit guard used by withTenant() fails regardless of the plan.
      await expect(c.query('select app.require_tenant()')).rejects.toMatchObject({ code: 'PT401' });
    });
    await insertSchool(app, SYNTHETIC.tenantA, 'مدرسة النيل');
    await withRawClientForTests(h.urls.app, async (c) => {
      // Non-empty table, no context: the policy raises instead of leaking or silently filtering.
      await expect(c.query('select * from core_tenancy.schools')).rejects.toMatchObject({ code: 'PT401' });
    });
  });

  it('does not leak context on a reused pooled connection (SET LOCAL semantics)', async () => {
    await withRawClientForTests(h.urls.app, async (c) => {
      await c.query('begin');
      await c.query("select set_config('app.tenant_id', $1, true)", [SYNTHETIC.tenantA]);
      const inTx = await c.query('select count(*)::int as n from core_tenancy.schools');
      expect(inTx.rows[0].n).toBeGreaterThan(0);
      await c.query('commit');
      // Same connection, after COMMIT: the setting reads back as '' and every tenant query is refused.
      expect((await c.query("select current_setting('app.tenant_id', true) as v")).rows[0].v).toBe('');
      await expect(c.query('select count(*) from core_tenancy.schools')).rejects.toMatchObject({ code: 'PT401' });
    });
  });

  it('serves successive tenants on the SAME pooled connection without crossover', async () => {
    await insertSchool(app, SYNTHETIC.tenantB, 'مدرسة الأمل');
    const seen = async (tenantId: string) =>
      app.withTenant(tenantId, async (tx) => {
        const pid = (await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`)).rows[0]!.pid;
        const tenants = (await tx.execute<{ tenant_id: string }>(sql`select distinct tenant_id from core_tenancy.schools`)).rows.map((r) => r.tenant_id);
        return { pid, tenants };
      });
    const a1 = await seen(SYNTHETIC.tenantA);
    const b1 = await seen(SYNTHETIC.tenantB);
    const a2 = await seen(SYNTHETIC.tenantA);
    expect(new Set([a1.pid, b1.pid, a2.pid]).size).toBe(1); // one physical connection
    expect(a1.tenants).toEqual([SYNTHETIC.tenantA]);
    expect(b1.tenants).toEqual([SYNTHETIC.tenantB]);
    expect(a2.tenants).toEqual([SYNTHETIC.tenantA]);
  });
});

describe('passive cross-tenant traversal is refused by the database', () => {
  it('cannot read, update, delete or insert another tenant’s rows', async () => {
    const bSchool = await insertSchool(app, SYNTHETIC.tenantB, 'مدرسة الشروق');
    await app.withTenant(SYNTHETIC.tenantA, async (tx) => {
      // The application "forgets" its tenant filter: the database still filters.
      const read = await tx.execute(sql`select * from core_tenancy.schools where id = ${bSchool}`);
      expect(read.rows).toHaveLength(0);
      const upd = await tx.execute(sql`update core_tenancy.schools set name_en = 'pwned' where id = ${bSchool}`);
      expect(upd.rowCount).toBe(0);
      const del = await tx.execute(sql`delete from core_tenancy.schools where id = ${bSchool}`);
      expect(del.rowCount).toBe(0);
    });
    const insertForeign = app.withTenant(SYNTHETIC.tenantA, async (tx) =>
      tx.execute(sql`insert into core_tenancy.schools (tenant_id, id, name_ar, name_en, curriculum_profile, created_by)
        values (${SYNTHETIC.tenantB}, gen_random_uuid(), 'x', 'x', 'SD', 'test')`),
    );
    await expect(insertForeign).rejects.toSatisfy((e: unknown) => sqlState(e) === '42501');
    const intact = await inspect(h, async (c) => (await c.query('select name_en from core_tenancy.schools where id = $1', [bSchool])).rows[0].name_en);
    expect(intact).toBe('School');
  });

  it('app_role cannot read identity tables nor touch the job queue', async () => {
    await withRawClientForTests(h.urls.app, async (c) => {
      await expect(c.query('select * from pgboss.job limit 1')).rejects.toMatchObject({ code: '42501' });
      await expect(c.query('select * from platform_events.outbox limit 1')).rejects.toMatchObject({ code: '42501' });
    });
  });
});

describe('CI guard: database security', () => {
  it('passes on the migrated database', async () => {
    expect(await checkDatabaseSecurity(h.urls.migrator)).toEqual([]);
  });

  it('fails when any non-superuser role gets BYPASSRLS, and when a tenant table is not forced', async () => {
    await inspect(h, async (c) => {
      await c.query('create role rogue_bypass nologin bypassrls');
      await c.query('alter table core_config.settings no force row level security');
    });
    try {
      const violations = await checkDatabaseSecurity(h.urls.migrator);
      expect(violations).toContain('role rogue_bypass has BYPASSRLS');
      expect(violations).toContain('core_config.settings has tenant_id but RLS is not FORCED');
    } finally {
      await inspect(h, async (c) => {
        await c.query('drop role rogue_bypass');
        await c.query('alter table core_config.settings force row level security');
      });
    }
    expect(await checkDatabaseSecurity(h.urls.migrator)).toEqual([]);
  });

  it('exposes the guard error as a typed tenant-context error', () => {
    expect(isTenantContextError(new TenantContextError())).toBe(true);
  });
});
