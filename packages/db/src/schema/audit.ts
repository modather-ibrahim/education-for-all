import { jsonb, pgSchema, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { tenantColumns } from './columns.js';

export const coreAudit = pgSchema('core_audit');

/** Append-only audit trail: INSERT only for the application; UPDATE/DELETE/TRUNCATE blocked by trigger. */
export const auditLog = coreAudit.table(
  'audit_log',
  {
    ...tenantColumns,
    id: uuid('id').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    actor: text('actor').notNull(),
    action: text('action').notNull(),
    subject: text('subject').notNull(),
    data: jsonb('data').notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.id] })],
);
