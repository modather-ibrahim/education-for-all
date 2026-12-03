import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { TenantTx } from './client.js';

export interface AuditChainVerificationResult {
  readonly valid: boolean;
  readonly count: number;
  readonly lastSeq: number;
  readonly headHash: string;
  readonly brokenAtSeq: number | null;
}

export interface AuditChainRowInput {
  readonly prevHash: string;
  readonly seq: string;
  readonly tenantId: string;
  readonly id: string;
  readonly occurredAtUtc: string;
  readonly actor: string;
  readonly action: string;
  readonly subject: string;
  readonly dataText: string;
}

/** Deterministic length-framed SHA-256 link calculation matching `app.audit_hash_payload()` in PostgreSQL. */
export function computeAuditRowHash(row: AuditChainRowInput): string {
  const frame = (v: string) => `${Buffer.byteLength(v, 'utf8')}:${v}`;
  const payload = [
    row.prevHash,
    row.seq,
    row.tenantId,
    row.id,
    row.occurredAtUtc,
    row.actor,
    row.action,
    row.subject,
    row.dataText,
  ]
    .map(frame)
    .join('|');
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}

/**
 * Verifies the entire hash-chained audit trail for the current tenant inside RLS (`NFR-AUD-01..06`).
 * Detects any gap, sequence reordering, broken prev_hash link, or silent mutation of row contents.
 */
export async function verifyAuditChain(tx: TenantTx): Promise<AuditChainVerificationResult> {
  const rows = (
    await tx.execute<{
      seq: string;
      tenant_id: string;
      id: string;
      occurred_at_utc: string;
      actor: string;
      action: string;
      subject: string;
      data_text: string;
      prev_hash: string;
      row_hash: string;
    }>(sql`
      select seq::text as seq,
             tenant_id::text as tenant_id,
             id::text as id,
             to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as occurred_at_utc,
             actor,
             action,
             subject,
             data::text as data_text,
             prev_hash,
             row_hash
      from core_audit.audit_log
      order by core_audit.audit_log.seq asc
    `)
  ).rows;

  let expectedSeq = 1;
  let expectedPrevHash = 'GENESIS';

  for (const row of rows) {
    const seqNum = Number(row.seq);
    if (seqNum !== expectedSeq || row.prev_hash !== expectedPrevHash) {
      return {
        valid: false,
        count: rows.length,
        lastSeq: rows.length > 0 ? Number(rows[rows.length - 1]!.seq) : 0,
        headHash: expectedPrevHash,
        brokenAtSeq: seqNum > 0 ? seqNum : expectedSeq,
      };
    }

    const expectedHash = computeAuditRowHash({
      prevHash: row.prev_hash,
      seq: row.seq,
      tenantId: row.tenant_id,
      id: row.id,
      occurredAtUtc: row.occurred_at_utc,
      actor: row.actor,
      action: row.action,
      subject: row.subject,
      dataText: row.data_text,
    });

    if (row.row_hash !== expectedHash) {
      return {
        valid: false,
        count: rows.length,
        lastSeq: Number(rows[rows.length - 1]!.seq),
        headHash: row.row_hash,
        brokenAtSeq: seqNum,
      };
    }

    expectedSeq += 1;
    expectedPrevHash = row.row_hash;
  }

  return {
    valid: true,
    count: rows.length,
    lastSeq: rows.length > 0 ? Number(rows[rows.length - 1]!.seq) : 0,
    headHash: expectedPrevHash,
    brokenAtSeq: null,
  };
}
