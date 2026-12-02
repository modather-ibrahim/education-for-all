---
name: drizzle-postgres-rls
description: >-
  Use when designing or reviewing Drizzle ORM schemas, SQL migrations, PostgreSQL
  FORCE RLS policies, database roles, withTenant(), outbox_relay, pg-boss queues,
  or gapless numbering in packages/db and apps/worker.
---

# Drizzle ORM + node-postgres + FORCE RLS + Outbox

## Stack Versions
- `drizzle-orm@^0.45`, `drizzle-kit@^0.31`, `pg@^8` (`node-postgres`), `pg-boss@^12`, `uuid@^14`
- **Never** use `postgres.js` (`postgres`), `Prisma`, or `Redis`. Only `packages/db` may import `pg` or `drizzle-orm/node-postgres`.

## Mandatory Rules

1. **SQL Migrations & RLS (No `drizzle-kit push`):**
   - Generate schema diffs via `pnpm --filter @pc/db run db:generate` and write explicit reviewed SQL migrations for `RLS`, `FORCE ROW LEVEL SECURITY`, functions, and role grants.
   - **Never** use `drizzle-kit push` anywhere (blocked by `static-guards.mjs`).

2. **Tenant Isolation & `withTenant()`:**
   - Every tenant-scoped table MUST have `tenant_id`, `ENABLE ROW LEVEL SECURITY`, and `FORCE ROW LEVEL SECURITY`.
   - `withTenant(tx)` is the sole exported tenant-scoped DB entry point: set `app.tenant_id` via `set_config(..., true)` AND **explicitly call `app.require_tenant()` at the start of `withTenant()`**, in addition to calling `app.require_tenant()` inside RLS policies.
   - Verify fail-closed behavior with integration tests against a real PostgreSQL container: pool-leakage test, cross-tenant negative test, and empty-table `app.require_tenant()` rejection test.

3. **Strict PostgreSQL Role Separation:**
   - `migrator_role`: owns tables and runs migrations.
   - `app_role`: non-owner, **never** granted `BYPASSRLS` (checked by `pnpm guard:rls`).
   - `outbox_relay`: non-owner, **never** `BYPASSRLS`; uses explicit policy `CREATE POLICY relay_all ON outbox TO outbox_relay USING (true)`.
   - `auth_role`: scoped to `core_iam` schema only.

4. **Transactional Outbox (Zero Double-Publish):**
   - Application transactions write domain rows + an append-only `outbox` row **only**. **Never** enqueue the same event directly into `pg-boss` inside the app transaction.
   - `outbox_relay` alone reads `outbox`, sends jobs to `pg-boss` (passing the same `pg` transaction/client), and records progress in `outbox_deliveries` within a single Drizzle transaction.

5. **Idempotency, UUIDv7 & Gapless Numbering:**
   - Generate UUIDv7 in the application (`uuid`).
   - Financial/numbered records include `origin_node` and use a row-locked counter table per `(tenant, origin_node, series, year)` — tested with 100 parallel issuances (zero gaps, zero duplicates).
   - Offline/replayed mutations enforce unique `(tenant_id, operation_id)` + `payload_hash` in the same transaction as domain writes and outbox insertion.

## Verification
- `pnpm --filter @pc/db run typecheck`
- `pnpm guard:rls`
- `pnpm --filter @pc/db run test:integration`
