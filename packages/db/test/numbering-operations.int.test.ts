import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { SYNTHETIC } from '@pc/testkit';
import { newId } from '@pc/ports';
import { createDatabase, nextDocumentNumber, OperationConflictError, runOperation, type Database } from '../src/index.js';
import { inspect, startHarness, type Harness } from './harness.js';

let h: Harness;
let app: Database;

beforeAll(async () => {
  h = await startHarness();
  app = createDatabase({ url: h.urls.app, max: 20 });
});
afterAll(async () => {
  await app?.close();
  await h?.stop();
});

const receipt = { originNode: 'cell-uae-1', docType: 'receipt', fiscalYear: 2026 };

describe('gapless numbering with a row lock (ADR-11)', () => {
  it('100 parallel issues produce 1..100 with no gap and no duplicate', async () => {
    const numbers = await Promise.all(
      Array.from({ length: 100 }, () => app.withTenant(SYNTHETIC.tenantA, (tx) => nextDocumentNumber(tx, receipt))),
    );
    const sorted = numbers.map(Number).sort((a, b) => a - b);
    expect(sorted).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
  });

  it('a rolled-back issue gives its number back (no gap)', async () => {
    await expect(
      app.withTenant(SYNTHETIC.tenantA, async (tx) => {
        await nextDocumentNumber(tx, receipt);
        throw new Error('document insert failed');
      }),
    ).rejects.toThrow();
    expect(await app.withTenant(SYNTHETIC.tenantA, (tx) => nextDocumentNumber(tx, receipt))).toBe(101n);
  });

  it('keeps separate series per tenant, origin node, document type and fiscal year', async () => {
    expect(await app.withTenant(SYNTHETIC.tenantB, (tx) => nextDocumentNumber(tx, receipt))).toBe(1n);
    expect(await app.withTenant(SYNTHETIC.tenantA, (tx) => nextDocumentNumber(tx, { ...receipt, originNode: 'lan-school-7' }))).toBe(1n);
    expect(await app.withTenant(SYNTHETIC.tenantA, (tx) => nextDocumentNumber(tx, { ...receipt, fiscalYear: 2027 }))).toBe(1n);
  });
});

describe('idempotent operations bound to payload_hash (TADR-13 §2.3)', () => {
  const createSchool = (operationId: string, payload: { nameAr: string }) =>
    app.withTenant(SYNTHETIC.tenantA, (tx) =>
      runOperation(tx, { operationId, kind: 'school.create', actor: 'test', payload }, async () => {
        const id = newId();
        await tx.execute(sql`insert into core_tenancy.schools (tenant_id, id, name_ar, name_en, curriculum_profile, created_by)
          values ((select app.require_tenant()), ${id}, ${payload.nameAr}, 'Op', 'SD', 'test')`);
        return { schoolId: id };
      }),
    );
  const schoolsNamed = (nameAr: string) =>
    inspect(h, async (c) => (await c.query('select count(*)::int as n from core_tenancy.schools where name_ar = $1', [nameAr])).rows[0].n as number);

  it('replaying the same operation twice has exactly one effect', async () => {
    const op = newId();
    const first = await createSchool(op, { nameAr: 'مدرسة العملية' });
    const second = await createSchool(op, { nameAr: 'مدرسة العملية' });
    expect(first.replayed).toBe(false);
    expect(second).toEqual({ result: first.result, replayed: true });
    expect(await schoolsNamed('مدرسة العملية')).toBe(1);
  });

  it('the same operation id with a different payload is refused', async () => {
    const op = newId();
    await createSchool(op, { nameAr: 'حمولة أولى' });
    await expect(createSchool(op, { nameAr: 'حمولة مختلفة' })).rejects.toBeInstanceOf(OperationConflictError);
    expect(await schoolsNamed('حمولة مختلفة')).toBe(0);
  });

  it('concurrent replays of the same operation still produce one effect', async () => {
    const op = newId();
    const outcomes = await Promise.all(Array.from({ length: 8 }, () => createSchool(op, { nameAr: 'مدرسة متزامنة' })));
    expect(outcomes.filter((o) => !o.replayed)).toHaveLength(1);
    expect(await schoolsNamed('مدرسة متزامنة')).toBe(1);
  });
});

describe('Arabic normalisation and trigram search (T110 §3.6)', () => {
  it('app.ar_normalize unifies hamza, alef maqsura, ta marbuta, diacritics, tatweel and digits', async () => {
    const out = await inspect(h, async (c) =>
      (await c.query(`select app.ar_normalize($1) as a, app.ar_normalize($2) as b, app.ar_normalize($3) as c`,
        ['مَدْرَسَةُ الأَمَــل', 'إلى مكة', 'الصف ٣ب  Grade'])).rows[0],
    );
    expect(out).toEqual({ a: 'مدرسه الامل', b: 'الي مكه', c: 'الصف 3ب grade' });
  });

  it('finds a school by a differently written name through the trigram index', async () => {
    const id = newId();
    await app.withTenant(SYNTHETIC.tenantA, (tx) =>
      tx.execute(sql`insert into core_tenancy.schools (tenant_id, id, name_ar, name_en, curriculum_profile, created_by)
        values ((select app.require_tenant()), ${id}, 'مدرسة الأمل النموذجية', 'Al Amal Model School', 'SD', 'test')`),
    );
    const hits = await app.withTenant(SYNTHETIC.tenantA, async (tx) =>
      (await tx.execute<{ id: string }>(sql`select id from core_tenancy.schools
        where app.ar_normalize(${'الامل النموذجيه'}) <% name_norm
        order by word_similarity(app.ar_normalize(${'الامل النموذجيه'}), name_norm) desc limit 1`)).rows,
    );
    expect(hits[0]?.id).toBe(id);
  });
});
