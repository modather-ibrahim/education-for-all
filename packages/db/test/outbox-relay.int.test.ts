import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { SYNTHETIC } from '@pc/testkit';
import { createDatabase, OutboxRelay, type Database } from '../src/index.js';
import { createBoss, PgBossQueue, QUEUES, type Job, type PgBoss } from '../src/queue/index.js';
import { withRawClientForTests } from '../src/admin/index.js';
import { inspect, insertSchool, startHarness, type Harness } from './harness.js';

let h: Harness;
let app: Database;
let relayBoss: PgBoss;

const route = (topic: string) => (topic.startsWith('school.') ? QUEUES.platformEvents : null);

async function createSchoolWithEvent(db: Database, tenantId: string, name: string): Promise<string> {
  return db.withTenant(tenantId, async (tx, scope) => {
    const id = (await tx.execute<{ id: string }>(sql`insert into core_tenancy.schools (tenant_id, id, name_ar, name_en, curriculum_profile, created_by)
      values ((select app.require_tenant()), gen_random_uuid(), ${name}, 'School', 'SD', 'test') returning id`)).rows[0]!.id;
    scope.emit({ topic: 'school.created', aggregateType: 'school', aggregateId: id, payload: { name } });
    return id;
  });
}

const counts = () =>
  inspect(h, async (c) => {
    const r = await c.query(`select
      (select count(*)::int from platform_events.outbox) as outbox,
      (select count(*)::int from platform_events.outbox_deliveries) as deliveries,
      (select count(*)::int from pgboss.job where name = $1) as jobs`, [QUEUES.platformEvents]);
    return r.rows[0] as { outbox: number; deliveries: number; jobs: number };
  });

beforeAll(async () => {
  h = await startHarness();
  app = createDatabase({ url: h.urls.app, max: 1 });
  relayBoss = createBoss({ url: h.urls.relay });
  relayBoss.on('error', () => undefined);
  await relayBoss.start();
});
afterAll(async () => {
  await relayBoss?.stop({ graceful: false });
  await app?.close();
  await h?.stop();
});

describe('transactional outbox', () => {
  it('a rolled-back transaction leaves no outbox row (and no business row)', async () => {
    const before = await counts();
    await expect(
      app.withTenant(SYNTHETIC.tenantA, async (tx, scope) => {
        await tx.execute(sql`insert into core_tenancy.schools (tenant_id, id, name_ar, name_en, curriculum_profile, created_by)
          values ((select app.require_tenant()), gen_random_uuid(), 'مدرسة ملغاة', 'Rolled back', 'SD', 'test')`);
        scope.emit({ topic: 'school.created', aggregateType: 'school', aggregateId: 'x', payload: {} });
        throw new Error('business rule failed');
      }),
    ).rejects.toThrow('business rule failed');
    expect(await counts()).toEqual(before);
    const ghost = await inspect(h, async (c) => (await c.query(`select count(*)::int as n from core_tenancy.schools where name_en = 'Rolled back'`)).rows[0].n);
    expect(ghost).toBe(0);
  });

  it('writes outbox rows last, with a gapless per-tenant sequence', async () => {
    await createSchoolWithEvent(app, SYNTHETIC.tenantA, 'أ١');
    await createSchoolWithEvent(app, SYNTHETIC.tenantA, 'أ٢');
    await createSchoolWithEvent(app, SYNTHETIC.tenantB, 'ب١');
    const seqs = await inspect(h, async (c) =>
      (await c.query(`select tenant_id, array_agg(seq::int order by seq) as seqs from platform_events.outbox group by tenant_id`)).rows,
    );
    const byTenant = Object.fromEntries(seqs.map((r: { tenant_id: string; seqs: number[] }) => [r.tenant_id, r.seqs]));
    expect(byTenant[SYNTHETIC.tenantA]).toEqual([1, 2]);
    expect(byTenant[SYNTHETIC.tenantB]).toEqual([1]);
  });

  it('the application role can neither publish a job directly nor rewrite the outbox', async () => {
    await withRawClientForTests(h.urls.app, async (c) => {
      await expect(c.query(`insert into pgboss.job (name, data) values ('platform.events', '{}')`)).rejects.toMatchObject({ code: '42501' });
      await c.query('begin');
      await c.query("select set_config('app.tenant_id', $1, true)", [SYNTHETIC.tenantA]);
      await expect(c.query(`update platform_events.outbox set topic = 'x'`)).rejects.toMatchObject({ code: '42501' });
      await c.query('rollback');
    });
  });
});

describe('outbox relay (outbox_relay role, no BYPASSRLS)', () => {
  it('a relay crash before COMMIT allows a retry with no double publication, and the outbox stays append-only', async () => {
    const queue = new PgBossQueue(relayBoss);
    const xminBefore = await inspect(h, async (c) => (await c.query('select id, xmin::text as x from platform_events.outbox order by id')).rows);
    const start = await counts();
    expect(start.deliveries).toBe(0);

    // 1) Soft crash: an exception after publishing, before COMMIT.
    const crashing = new OutboxRelay({
      url: h.urls.relay, queue, route,
      beforeCommit: async ({ published }) => {
        expect(published).toBe(3);
        throw new Error('relay crashed before COMMIT');
      },
    });
    await expect(crashing.relayOnce()).rejects.toThrow('relay crashed before COMMIT');
    await crashing.close();
    expect(await counts()).toMatchObject({ deliveries: 0, jobs: 0 });

    // 2) Hard crash: the relay's backend is killed mid-transaction (power cut / OOM kill).
    const killed = new OutboxRelay({
      url: h.urls.relay, queue, route,
      beforeCommit: async ({ backendPid }) => {
        await inspect(h, async (c) => c.query('select pg_terminate_backend($1)', [backendPid]));
      },
    });
    await expect(killed.relayOnce()).rejects.toThrow();
    await killed.close().catch(() => undefined);
    expect(await counts()).toMatchObject({ deliveries: 0, jobs: 0 });

    // 3) Retry: every event is published exactly once.
    const relay = new OutboxRelay({ url: h.urls.relay, queue, route });
    const first = await relay.relayOnce();
    expect(first).toHaveLength(3);
    expect(first.every((e) => e.jobId === e.outboxId)).toBe(true);
    expect(await relay.relayOnce()).toHaveLength(0); // nothing left to publish
    const after = await counts();
    expect(after).toMatchObject({ outbox: start.outbox, deliveries: 3, jobs: 3 });
    const perId = await inspect(h, async (c) => (await c.query(`select id::text, count(*)::int as n from pgboss.job where name = $1 group by id`, [QUEUES.platformEvents])).rows);
    expect(perId.every((r: { n: number }) => r.n === 1)).toBe(true);

    // The outbox was never updated (same tuple versions) and cannot be, even by its owner.
    const xminAfter = await inspect(h, async (c) => (await c.query('select id, xmin::text as x from platform_events.outbox order by id')).rows);
    expect(xminAfter).toEqual(xminBefore);
    await withRawClientForTests(h.urls.relay, async (c) => {
      await expect(c.query(`update platform_events.outbox set topic = 'x'`)).rejects.toMatchObject({ code: '42501' });
      await expect(c.query(`delete from platform_events.outbox`)).rejects.toMatchObject({ code: '42501' });
    });
    await withRawClientForTests(h.urls.migrator, async (c) => {
      await c.query("select set_config('app.tenant_id', $1, false)", [SYNTHETIC.tenantA]);
      await expect(c.query(`delete from platform_events.outbox`)).rejects.toMatchObject({ code: 'PT409' });
      await expect(c.query(`truncate platform_events.outbox`)).rejects.toMatchObject({ code: 'PT409' });
    });
    await relay.close();
  });

  it('two tenants’ pg-boss jobs processed on ONE reused connection each see only their own tenant', async () => {
    const workerDb = createDatabase({ url: h.urls.app, max: 1 });
    const worker = createBoss({ url: h.urls.worker });
    worker.on('error', () => undefined);
    await worker.start();
    await insertSchool(workerDb, SYNTHETIC.tenantB, 'مدرسة ب٢');
    const aId = await createSchoolWithEvent(app, SYNTHETIC.tenantA, 'حدث أ');
    const bId = await createSchoolWithEvent(app, SYNTHETIC.tenantB, 'حدث ب');
    const relay = new OutboxRelay({ url: h.urls.relay, queue: new PgBossQueue(relayBoss), route });
    await relay.relayOnce();
    await relay.close();

    const seen: Array<{ tenantId: string; pid: number; visibleTenants: string[]; found: boolean }> = [];
    const targets = new Set([aId, bId]);
    await new Promise<void>((resolve, reject) => {
      worker
        .work<{ tenantId: string; aggregateId: string }>(QUEUES.platformEvents, { batchSize: 1, pollingIntervalSeconds: 0.5 }, async ([job]: Job<{ tenantId: string; aggregateId: string }>[]) => {
          if (!job) return;
          const r = await workerDb.withTenant(job.data.tenantId, async (tx) => {
            const pid = (await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`)).rows[0]!.pid;
            const visible = (await tx.execute<{ tenant_id: string }>(sql`select distinct tenant_id from core_tenancy.schools`)).rows.map((x) => x.tenant_id);
            const found = (await tx.execute(sql`select 1 from core_tenancy.schools where id = ${job.data.aggregateId}`)).rows.length === 1;
            return { pid, visibleTenants: visible, found };
          });
          if (targets.has(job.data.aggregateId)) seen.push({ tenantId: job.data.tenantId, ...r });
          if (seen.length === 2) resolve();
        })
        .catch(reject);
    });
    await worker.stop({ graceful: false });
    await workerDb.close();

    expect(seen.map((s) => s.tenantId).sort()).toEqual([SYNTHETIC.tenantA, SYNTHETIC.tenantB].sort());
    expect(new Set(seen.map((s) => s.pid)).size).toBe(1); // same physical connection for both jobs
    for (const s of seen) {
      expect(s.found).toBe(true);
      expect(s.visibleTenants).toEqual([s.tenantId]);
    }
  });
});
