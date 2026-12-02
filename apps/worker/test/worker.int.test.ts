import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, sql } from '@pc/db';
import { provisionDatabase } from '@pc/db/admin';
import { asTenantId, storageKeys } from '@pc/ports';
import { LocalStorageAdapter } from '@pc/ports/local-storage';
import { startPostgres, SYNTHETIC, TEST_ROLE_PASSWORDS, type TestDatabase } from '@pc/testkit';
import { PlaywrightPdfRenderer } from '../src/pdf/renderer.js';
import { startWorker, type RunningWorker } from '../src/worker.js';
import { embeddedFonts } from './pdf-inspect.js';

let pg: TestDatabase;
let worker: RunningWorker;
let storage: LocalStorageAdapter;
let urls: Record<string, string>;
const renderer = new PlaywrightPdfRenderer({ concurrency: 1, recycleEvery: 25 });

beforeAll(async () => {
  pg = await startPostgres();
  ({ urls } = await provisionDatabase(pg.superuserUrl, TEST_ROLE_PASSWORDS));
  const admin = createDatabase({ url: urls['migrator']!, max: 1 });
  for (const tenant of [SYNTHETIC.tenantA, SYNTHETIC.tenantB]) {
    await admin.withTenant(tenant, (tx) => tx.execute(sql`insert into core_tenancy.tenants (tenant_id, code, name_ar, name_en, country_profile, region, created_by)
      values (${tenant}, ${tenant.slice(-1)}, 'اصطناعي', 'Synthetic', 'UAE', 'local', 'test')`));
  }
  await admin.close();
  storage = new LocalStorageAdapter(await mkdtemp(join(tmpdir(), 'pc-worker-')));
  worker = await startWorker(
    { profile: 'lan', appDbUrl: urls['app']!, relayDbUrl: urls['relay']!, workerDbUrl: urls['worker']!, dataDir: '-', relayIntervalMs: 200, pdfConcurrency: 1, browserRecycleEvery: 25 },
    { storage, renderer },
  );
});
afterAll(async () => {
  await worker?.stop();
  await pg?.stop();
});

async function waitFor<T>(fn: () => Promise<T | null>, timeoutMs = 60_000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - start > timeoutMs) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 250));
  }
}

describe('outbox → relay → pg-boss → PDF worker', () => {
  it('renders certificates requested by two tenants into each tenant’s own storage', async () => {
    const app = createDatabase({ url: urls['app']!, max: 1 });
    const ids = { [SYNTHETIC.tenantA]: '0190f5a0-0000-7000-8000-0000000000d1', [SYNTHETIC.tenantB]: '0190f5a0-0000-7000-8000-0000000000d2' };
    for (const [tenant, documentId] of Object.entries(ids)) {
      await app.withTenant(tenant, async (_tx, scope) => {
        scope.emit({ topic: 'document.certificate.requested', aggregateType: 'document', aggregateId: documentId,
          payload: { documentId, studentNameAr: 'محمد أحمد', studentNameEn: 'Mohamed Ahmed', gradeAr: 'الثالث', locale: 'ar' } });
      });
    }
    for (const [tenant, documentId] of Object.entries(ids)) {
      const pdf = await waitFor(() => storage.get(asTenantId(tenant), storageKeys.document(documentId)));
      expect(embeddedFonts(pdf).some((f) => f.startsWith('NotoNaskhArabic'))).toBe(true);
      // never written into the other tenant's storage
      const other = tenant === SYNTHETIC.tenantA ? SYNTHETIC.tenantB : SYNTHETIC.tenantA;
      expect(await storage.get(asTenantId(other), storageKeys.document(documentId))).toBeNull();
    }
    const audited = await app.withTenant(SYNTHETIC.tenantA, async (tx) =>
      (await tx.execute(sql`select count(*)::int as n from core_audit.audit_log where action = 'document.certificate.rendered'`)).rows[0]);
    expect(audited).toEqual({ n: 1 });
    expect(renderer.blockedRequests).toEqual([]);
    await app.close();
  });
});
