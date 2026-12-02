import { sql } from 'drizzle-orm';
import type { TenantTx } from './client.js';

export interface CounterKey {
  /** Issuing node: the cell, or a `lan` device (TADR-13 §3). */
  readonly originNode: string;
  readonly docType: string;
  readonly fiscalYear: number;
}

/**
 * Next gapless number for (tenant, origin_node, doc_type, fiscal_year) (ADR-11).
 * The UPSERT takes a row lock held until COMMIT, so concurrent issuers are serialised, and a rolled-back
 * transaction releases its number back (no gap). Must run in the same transaction as the document insert.
 */
export async function nextDocumentNumber(tx: TenantTx, key: CounterKey): Promise<bigint> {
  const result = await tx.execute<{ last_value: string }>(sql`
    insert into core_tenancy.document_counters (tenant_id, origin_node, doc_type, fiscal_year, last_value)
    values ((select app.require_tenant()), ${key.originNode}, ${key.docType}, ${key.fiscalYear}, 1)
    on conflict (tenant_id, origin_node, doc_type, fiscal_year)
    do update set last_value = core_tenancy.document_counters.last_value + 1, updated_at = now()
    returning last_value`);
  const value = result.rows[0]?.last_value;
  if (value === undefined) throw new Error('document counter allocation failed');
  return BigInt(value);
}
