import { bigint, jsonb, pgSchema, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { tenantColumns } from './columns.js';

export const platformEvents = pgSchema('platform_events');

/**
 * Transactional outbox, append-only. The application only INSERTs it, as the last statement of its
 * transaction; the relay only SELECTs it. Delivery progress lives in `outbox_deliveries`.
 */
export const outbox = platformEvents.table(
  'outbox',
  {
    ...tenantColumns,
    id: uuid('id').notNull(),
    seq: bigint('seq', { mode: 'bigint' }).notNull(),
    topic: text('topic').notNull(),
    aggregateType: text('aggregate_type').notNull(),
    aggregateId: text('aggregate_id').notNull(),
    payload: jsonb('payload').notNull(),
    operationId: uuid('operation_id'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.id] }), unique('outbox_tenant_seq_uq').on(t.tenantId, t.seq)],
);

/** Per-tenant sequence head for the outbox (row-locked, so the per-tenant sequence is gapless). */
export const outboxSequences = platformEvents.table(
  'outbox_sequences',
  {
    ...tenantColumns,
    lastSeq: bigint('last_seq', { mode: 'bigint' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId] })],
);

/** Written only by `outbox_relay`, in the same transaction as the pg-boss job it records. */
export const outboxDeliveries = platformEvents.table(
  'outbox_deliveries',
  {
    ...tenantColumns,
    outboxId: uuid('outbox_id').notNull(),
    queue: text('queue').notNull(),
    jobId: text('job_id').notNull(),
    relayedAt: timestamp('relayed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.outboxId] })],
);
