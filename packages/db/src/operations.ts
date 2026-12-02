import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { TenantTx } from './client.js';
import { OperationConflictError } from './errors.js';

/** Canonical JSON (sorted keys) so the hash does not depend on key order. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

export function payloadHash(payload: unknown): string {
  return createHash('sha256').update(canonicalJson(payload)).digest('hex');
}

export interface OperationInput {
  /** Client-generated UUIDv7 (TADR-13 §2.2). */
  readonly operationId: string;
  readonly kind: string;
  readonly actor: string;
  readonly payload: unknown;
}

export interface OperationOutcome<R> {
  readonly result: R;
  /** True when the stored result was returned and `apply` did not run. */
  readonly replayed: boolean;
}

/**
 * Applies an operation at most once per (tenant_id, operation_id), bound to its payload hash:
 * - first time: runs `apply` and records the result in the same transaction;
 * - same id + same payload: returns the stored result, no side effect;
 * - same id + different payload: OperationConflictError.
 * A transaction-scoped advisory lock serialises concurrent attempts of the same operation.
 */
export async function runOperation<R>(tx: TenantTx, input: OperationInput, apply: () => Promise<R>): Promise<OperationOutcome<R>> {
  const hash = payloadHash(input.payload);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended((select app.require_tenant())::text || ':' || ${input.operationId}, 0))`);
  const existing = await tx.execute<{ payload_hash: string; result: R }>(sql`
    select payload_hash, result from core_tenancy.operations where operation_id = ${input.operationId}`);
  const row = existing.rows[0];
  if (row) {
    if (row.payload_hash !== hash) throw new OperationConflictError(input.operationId);
    return { result: row.result, replayed: true };
  }
  const result = await apply();
  await tx.execute(sql`
    insert into core_tenancy.operations (tenant_id, operation_id, payload_hash, kind, result, created_by)
    values ((select app.require_tenant()), ${input.operationId}, ${hash}, ${input.kind}, ${JSON.stringify(result ?? null)}::jsonb, ${input.actor})`);
  return { result, replayed: false };
}
