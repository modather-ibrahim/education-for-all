import { sql } from 'drizzle-orm';
import { bigint, foreignKey, index, jsonb, pgSchema, primaryKey, smallint, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { auditColumns, tenantColumns } from './columns.js';

export const coreTenancy = pgSchema('core_tenancy');

/** One row per tenant. `tenant_id` is the primary key, so the same RLS policy shape applies. */
export const tenants = coreTenancy.table(
  'tenants',
  {
    ...tenantColumns,
    code: text('code').notNull().unique(),
    subdomain: text('subdomain').unique(),
    nameAr: text('name_ar').notNull(),
    nameEn: text('name_en').notNull(),
    countryProfile: text('country_profile').notNull(),
    region: text('region').notNull(),
    ...auditColumns,
  },
  (t) => [primaryKey({ columns: [t.tenantId] })],
);

/**
 * Zero-PII routing directory mapping subdomain -> tenant_id for BFF pre-tenant resolution (FS-TEN-01 / ADR-02).
 * Protected by RLS + FORCE RLS with read-only SELECT for app_role and writes restricted to migrator_role.
 */
export const tenantDirectory = coreTenancy.table('tenant_directory', {
  ...tenantColumns,
  subdomain: text('subdomain').notNull().unique(),
  countryProfile: text('country_profile').notNull(),
  region: text('region').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId] })]);

export const schools = coreTenancy.table(
  'schools',
  {
    ...tenantColumns,
    id: uuid('id').notNull(),
    nameAr: text('name_ar').notNull(),
    nameEn: text('name_en').notNull(),
    /** Normalised bilingual name for search (NFR-LOC-03), computed by the IMMUTABLE app.ar_normalize(). */
    nameNorm: text('name_norm').generatedAlwaysAs(sql`app.ar_normalize(name_ar || ' ' || name_en)`),
    curriculumProfile: text('curriculum_profile').notNull(),
    ...auditColumns,
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({ name: 'schools_tenant_fk', columns: [t.tenantId], foreignColumns: [tenants.tenantId] }),
  ],
);

/** Tenant membership lives in the RLS-protected core, not in the identity schema (`core_iam`). */
export const memberships = coreTenancy.table(
  'memberships',
  {
    ...tenantColumns,
    id: uuid('id').notNull(),
    userId: text('user_id').notNull(),
    role: text('role').notNull(),
    schoolId: uuid('school_id'),
    status: text('status').notNull().default('active'),
    suspendedAt: timestamp('suspended_at', { withTimezone: true }),
    suspendedReason: text('suspended_reason'),
    assuranceLevel: smallint('assurance_level').notNull().default(0),
    ...auditColumns,
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('memberships_user_role_uq').on(t.tenantId, t.userId, t.role),
    foreignKey({ name: 'memberships_tenant_fk', columns: [t.tenantId], foreignColumns: [tenants.tenantId] }),
    index('memberships_user_idx').on(t.tenantId, t.userId),
  ],
);

/** Branch-scoped encrypted identity documents (F1: default branch scope C; RT-13 cross-branch safeguarding). */
export const identityDocuments = coreTenancy.table(
  'identity_documents',
  {
    ...tenantColumns,
    id: uuid('id').notNull(),
    personId: uuid('person_id').notNull(),
    ownerUserId: text('owner_user_id'),
    schoolId: uuid('school_id'),
    docType: text('doc_type').notNull(),
    numberMasked: text('number_masked').notNull(),
    numberCiphertext: text('number_ciphertext').notNull(),
    numberBlindIndex: text('number_blind_index').notNull(),
    ...auditColumns,
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    index('identity_documents_school_idx').on(t.tenantId, t.schoolId),
  ],
);

/** Time-bounded school-admin-approved support access grants (FS-TRU-06: <= 72h, zero Vault). */
export const supportAccessGrants = coreTenancy.table(
  'support_access_grants',
  {
    ...tenantColumns,
    id: uuid('id').notNull(),
    supportUserId: text('support_user_id').notNull(),
    requestedBy: text('requested_by').notNull(),
    approvedBy: text('approved_by').notNull(),
    status: text('status').notNull().default('active'),
    modules: text('modules').array().notNull(),
    reason: text('reason').notNull(),
    validUntil: timestamp('valid_until', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    ...auditColumns,
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    index('support_grants_user_idx').on(t.tenantId, t.supportUserId, t.status),
  ],
);

/**
 * Idempotency ledger (TADR-13 §2.3): one row per (tenant_id, operation_id), bound to the payload hash.
 * Same id + same payload replays the stored result; same id + different payload is rejected.
 */
export const operations = coreTenancy.table(
  'operations',
  {
    ...tenantColumns,
    operationId: uuid('operation_id').notNull(),
    payloadHash: text('payload_hash').notNull(),
    kind: text('kind').notNull(),
    result: jsonb('result').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.operationId] })],
);

/** Gapless document numbering, one row-locked counter per (tenant, origin_node, doc_type, fiscal_year) (ADR-11). */
export const documentCounters = coreTenancy.table(
  'document_counters',
  {
    ...tenantColumns,
    originNode: text('origin_node').notNull(),
    docType: text('doc_type').notNull(),
    fiscalYear: smallint('fiscal_year').notNull(),
    lastValue: bigint('last_value', { mode: 'bigint' }).notNull().default(sql`0`),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.originNode, t.docType, t.fiscalYear] })],
);

export type Tenant = typeof tenants.$inferSelect;
export type School = typeof schools.$inferSelect;
export type Membership = typeof memberships.$inferSelect;
