import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { isUuid, newId, type TenantId } from '@pc/ports';
import * as schema from './schema/index.js';
import { TenantContextError } from './errors.js';

export type Schema = typeof schema;
type Db = NodePgDatabase<Schema>;
/** A transaction already bound to one tenant. The only handle application code ever receives. */
export type TenantTx = Parameters<Parameters<Db['transaction']>[0]>[0];

export interface OutboxEvent {
  readonly topic: string;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly payload: Record<string, unknown>;
  readonly operationId?: string;
}

export interface TenantScope {
  readonly tenantId: TenantId;
  /**
   * Buffers an outbox event. Buffered events are written after `fn` resolves, as the LAST statements
   * of the transaction, right before COMMIT, so they commit or roll back with the business rows.
   */
  emit(event: OutboxEvent): void;
}

export interface DatabaseOptions {
  readonly url: string;
  readonly max?: number;
  readonly applicationName?: string;
  readonly onPoolError?: (error: Error) => void;
}

export interface Database {
  /**
   * The single exported entry point to tenant data (MS-00 §1):
   * 1. BEGIN
   * 2. select set_config('app.tenant_id', $1, true)   -- transaction-local (SET LOCAL semantics)
   * 3. select app.require_tenant()                     -- explicit guard: fails even on empty tables
   * 4. fn(tx, scope)
   * 5. outbox rows (if any) as the last statements
   * 6. COMMIT
   */
  withTenant<T>(tenantId: TenantId | string, fn: (tx: TenantTx, scope: TenantScope) => Promise<T>): Promise<T>;
  /** Zero-PII BFF pre-tenant lookup mapping a subdomain to its tenant UUID (`FS-TEN-01`). */
  resolveTenantBySubdomain(subdomain: string): Promise<string | null>;
  /** Liveness probe (`select 1`); touches no tenant table. */
  ping(): Promise<void>;
  close(): Promise<void>;
}

export function createDatabase(options: DatabaseOptions): Database {
  const pool = new pg.Pool({
    connectionString: options.url,
    max: options.max ?? 10,
    application_name: options.applicationName ?? 'platform-core',
  });
  // A terminated idle connection (failover, admin kill) must not crash the process; pg reconnects.
  pool.on('error', (error) => options.onPoolError?.(error));
  pool.on('connect', (client) => client.on('error', (error) => options.onPoolError?.(error))); // also while checked out
  const db = drizzle(pool, { schema });

  return {
    async withTenant(tenantId, fn) {
      // The database guard is authoritative: an empty/invalid id reaches app.require_tenant() and fails there.
      const value = typeof tenantId === 'string' ? tenantId : '';
      return db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.tenant_id', ${value}, true)`);
        try {
          await tx.execute(sql`select app.require_tenant()`);
        } catch (error) {
          throw new TenantContextError(`tenant context rejected by app.require_tenant(): ${(error as Error).message}`, { cause: error });
        }
        if (!isUuid(value)) throw new TenantContextError('tenant id is not a UUID');
        const pending: OutboxEvent[] = [];
        const scope: TenantScope = {
          tenantId: tenantId as TenantId,
          emit: (event) => {
            pending.push(event);
          },
        };
        const result = await fn(tx, scope);
        for (const event of pending) await writeOutboxRow(tx, event);
        return result;
      });
    },
    async resolveTenantBySubdomain(subdomain: string): Promise<string | null> {
      const res = await pool.query<{ tenant_id: string }>(
        `select tenant_id from core_tenancy.tenant_directory where subdomain = $1 limit 1`,
        [subdomain.toLowerCase()],
      );
      return res.rows[0]?.tenant_id ?? null;
    },
    async ping() {
      await pool.query('select 1');
    },
    async close() {
      await pool.end();
    },
  };
}

/** Allocates the next per-tenant outbox sequence (row lock) and appends the event. INSERT only. */
async function writeOutboxRow(tx: TenantTx, event: OutboxEvent): Promise<void> {
  const seqResult = await tx.execute<{ last_seq: string }>(sql`
    insert into platform_events.outbox_sequences (tenant_id, last_seq)
    values ((select app.require_tenant()), 1)
    on conflict (tenant_id) do update set last_seq = platform_events.outbox_sequences.last_seq + 1
    returning last_seq`);
  const seq = seqResult.rows[0]?.last_seq;
  if (seq === undefined) throw new Error('outbox sequence allocation failed');
  await tx.execute(sql`
    insert into platform_events.outbox (tenant_id, id, seq, topic, aggregate_type, aggregate_id, payload, operation_id)
    values ((select app.require_tenant()), ${newId()}, ${seq}, ${event.topic}, ${event.aggregateType},
            ${event.aggregateId}, ${JSON.stringify(event.payload)}::jsonb, ${event.operationId ?? null})`);
}
