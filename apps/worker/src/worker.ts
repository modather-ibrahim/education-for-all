import { createDatabase, OutboxRelay, sql, type Database } from '@pc/db';
import { createBoss, PgBossQueue, QUEUES, type Job, type PgBoss } from '@pc/db/queue';
import { asTenantId, newId, storageKeys, type DocumentRendererPort, type StoragePort } from '@pc/ports';
import { isLocale } from '@pc/i18n';
import type { WorkerConfig } from './config.js';
import { certificateHtml } from './pdf/certificate.js';

/** Topic → queue routing for the relay. Unrouted topics are recorded as delivered without a job. */
export function route(topic: string): string | null {
  if (topic.startsWith('document.')) return QUEUES.documentsRender;
  return QUEUES.platformEvents;
}

interface EventJob {
  eventId: string;
  tenantId: string;
  topic: string;
  aggregateId: string;
  payload: Record<string, unknown>;
}

export interface RunningWorker {
  stop(): Promise<void>;
}

/**
 * Worker process: (1) the outbox relay loop as `outbox_relay`, (2) the pg-boss consumer as `jobs_worker`,
 * (3) tenant work through withTenant() on an app_role pool, (4) PDF rendering through the renderer port.
 */
export async function startWorker(config: WorkerConfig, deps: { storage: StoragePort; renderer: DocumentRendererPort }): Promise<RunningWorker> {
  const db: Database = createDatabase({ url: config.appDbUrl, max: Math.max(2, config.pdfConcurrency + 1), applicationName: 'worker' });
  const relayBoss: PgBoss = createBoss({ url: config.relayDbUrl, supervise: true });
  const consumer: PgBoss = createBoss({ url: config.workerDbUrl });
  for (const b of [relayBoss, consumer]) b.on('error', (e: unknown) => console.error('[pg-boss]', e));
  await relayBoss.start();
  await consumer.start();

  const relay = new OutboxRelay({ url: config.relayDbUrl, queue: new PgBossQueue(relayBoss), route, onPoolError: (e) => console.error('[relay]', e.message) });
  let stopping = false;
  const relayLoop = (async () => {
    while (!stopping) {
      try {
        const relayed = await relay.relayOnce();
        if (relayed.length === 0) await new Promise((r) => setTimeout(r, config.relayIntervalMs));
      } catch (error) {
        console.error('[relay] pass failed; retrying', (error as Error).message);
        await new Promise((r) => setTimeout(r, config.relayIntervalMs));
      }
    }
  })();

  await consumer.work<EventJob>(
    QUEUES.documentsRender,
    { batchSize: 1, localConcurrency: config.pdfConcurrency, pollingIntervalSeconds: 0.5 },
    async ([job]: Job<EventJob>[]) => {
      if (!job) return;
      await renderCertificate(job.data, db, deps);
    },
  );
  await consumer.work<EventJob>(QUEUES.platformEvents, { batchSize: 10, pollingIntervalSeconds: 1 }, async () => undefined);

  return {
    async stop() {
      stopping = true;
      await relayLoop;
      await consumer.stop({ graceful: true, timeout: 10_000 });
      await relayBoss.stop({ graceful: false });
      await relay.close();
      await deps.renderer.close();
      await db.close();
    },
  };
}

export async function renderCertificate(event: EventJob, db: Database, deps: { storage: StoragePort; renderer: DocumentRendererPort }): Promise<void> {
  if (event.topic !== 'document.certificate.requested') return;
  const p = event.payload;
  const documentId = String(p['documentId']);
  const locale = isLocale(p['locale']) ? p['locale'] : 'ar';
  const html = certificateHtml({
    documentId,
    studentNameAr: String(p['studentNameAr']),
    studentNameEn: String(p['studentNameEn']),
    gradeAr: String(p['gradeAr']),
    locale,
    issuedOn: new Date(),
  });
  const pdf = await deps.renderer.renderPdf({ html, locale });
  const tenantId = asTenantId(event.tenantId);
  await deps.storage.put(tenantId, storageKeys.document(documentId), pdf, 'application/pdf');
  await db.withTenant(tenantId, (tx) =>
    tx.execute(sql`insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
      values ((select app.require_tenant()), ${newId()}, 'worker', 'document.certificate.rendered', ${documentId}, ${JSON.stringify({ bytes: pdf.byteLength })}::jsonb)`),
  );
}
