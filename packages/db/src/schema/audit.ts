import { bigint, jsonb, pgSchema, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { tenantColumns } from './columns.js';

export const coreAudit = pgSchema('core_audit');

/** Append-only hash-chained audit trail: INSERT only for app_role; sequential SHA-256 chain via trigger. */
export const auditLog = coreAudit.table(
  'audit_log',
  {
    ...tenantColumns,
    id: uuid('id').notNull(),
    seq: bigint('seq', { mode: 'bigint' }).notNull().default(0n),
    prevHash: text('prev_hash').notNull().default('GENESIS'),
    rowHash: text('row_hash').notNull().default(''),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    actor: text('actor').notNull(),
    action: text('action').notNull(),
    subject: text('subject').notNull(),
    data: jsonb('data').notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.id] })],
);

/** Per-tenant row-locked head pointer for linearising concurrent audit_log inserts. */
export const auditChainHeads = coreAudit.table(
  'audit_chain_heads',
  {
    ...tenantColumns,
    lastSeq: bigint('last_seq', { mode: 'bigint' }).notNull().default(0n),
    headHash: text('head_hash').notNull().default('GENESIS'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tenantId] })],
);
