import { integer, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/** Mandatory tenant column on every tenant table (T110 §3.2). */
export const tenantColumns = {
  tenantId: uuid('tenant_id').notNull(),
};

/** Mandatory bookkeeping columns (T110 §3.2): optimistic concurrency `version` and authorship. */
export const auditColumns = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  version: integer('version').notNull().default(1),
  createdBy: text('created_by').notNull(),
};
