import { jsonb, pgSchema, primaryKey, text, unique, uuid } from 'drizzle-orm/pg-core';
import { auditColumns, tenantColumns } from './columns.js';

export const coreConfig = pgSchema('core_config');

/**
 * Tenant- and school-layer setting values. Country and curriculum layers are versioned profile data
 * compiled into the build (`profiles/`), never rows here. No foreign key to `core_tenancy`:
 * cross-schema foreign keys are forbidden (T110 §3.2, DM-02).
 */
export const settings = coreConfig.table(
  'settings',
  {
    ...tenantColumns,
    id: uuid('id').notNull(),
    layer: text('layer', { enum: ['tenant', 'school'] }).notNull(),
    schoolId: uuid('school_id'),
    key: text('key').notNull(),
    value: jsonb('value').notNull(),
    reason: text('reason').notNull(),
    ...auditColumns,
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('settings_scope_key_uq').on(t.tenantId, t.layer, t.schoolId, t.key).nullsNotDistinct(),
  ],
);
