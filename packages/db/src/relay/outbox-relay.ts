import { sql, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { QueuePort, SqlExecutor } from '@pc/ports';

export interface RelayRoute {
  /** Returns the queue for a topic, or null to record the event as delivered without a job. */
  (topic: string): string | null;
}

export interface OutboxRelayOptions {
  /** Connection string for the dedicated `outbox_relay` role (no BYPASSRLS; policy relay_all). */
  readonly url: string;
  readonly queue: QueuePort;
  readonly route: RelayRoute;
  readonly batchSize?: number;
  /** Test seam: runs inside the relay transaction after publishing and before COMMIT. */
  readonly beforeCommit?: (ctx: { backendPid: number; published: number }) => Promise<void>;
  readonly onPoolError?: (error: Error) => void;
}

export interface RelayedEvent {
  readonly tenantId: string;
  readonly outboxId: string;
  readonly topic: string;
  readonly jobId: string | null;
}

interface OutboxRow extends Record<string, unknown> {
  tenant_id: string;
  id: string;
  seq: string;
  topic: string;
  aggregate_type: string;
  aggregate_id: string;
  payload: Record<string, unknown>;
  occurred_at: string;
}

/** Turns pg-boss `$n` SQL text + values into a Drizzle SQL object so it runs inside the relay transaction. */
export function toDrizzleSql(text: string, values: readonly unknown[] = []): SQL {
  const chunks: SQL[] = [];
  const re = /\$(\d+)/g;
  let last = 0;
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    chunks.push(sql.raw(text.slice(last, m.index)));
    const index = Number(m[1]) - 1;
    // sql.param keeps arrays/objects as ONE bound parameter (a plain interpolation would expand arrays).
    chunks.push(sql`${sql.param(values[index])}`);
    last = m.index + m[0].length;
  }
  chunks.push(sql.raw(text.slice(last)));
  return sql.join(chunks);
}

/**
 * Outbox relay (TADR-06, T110 §4.4). One relay transaction per batch:
 *   claim undelivered outbox rows by INSERTing their `outbox_deliveries` rows (ON CONFLICT DO NOTHING),
 *   publish each claimed event with boss.send() THROUGH THE SAME TRANSACTION, then COMMIT.
 * A crash before COMMIT rolls back both the delivery rows and the jobs, so the next pass republishes
 * exactly once. The job id is the outbox id, so pg-boss itself also refuses a duplicate.
 * The outbox table is only ever read: it stays 100% append-only.
 */
export class OutboxRelay {
  readonly #pool: pg.Pool;
  readonly #db;

  constructor(private readonly options: OutboxRelayOptions) {
    this.#pool = new pg.Pool({ connectionString: options.url, max: 2, application_name: 'outbox-relay' });
    // A terminated idle connection (failover, admin kill) must not crash the process; pg reconnects.
    this.#pool.on('error', (error) => options.onPoolError?.(error));
    this.#pool.on('connect', (client) => client.on('error', (error) => options.onPoolError?.(error))); // also while checked out
    this.#db = drizzle(this.#pool);
  }

  async relayOnce(): Promise<RelayedEvent[]> {
    const batchSize = this.options.batchSize ?? 100;
    return this.#db.transaction(async (tx) => {
      const executor: SqlExecutor = {
        executeSql: async (text, values) => {
          const res = await tx.execute(toDrizzleSql(text, values ?? []));
          return { rows: res.rows };
        },
      };
      const candidates = await tx.execute<OutboxRow>(sql`
        select o.tenant_id, o.id, o.seq, o.topic, o.aggregate_type, o.aggregate_id, o.payload, o.occurred_at
        from platform_events.outbox o
        where not exists (
          select 1 from platform_events.outbox_deliveries d where d.tenant_id = o.tenant_id and d.outbox_id = o.id)
        order by o.tenant_id, o.seq
        limit ${batchSize}`);
      const relayed: RelayedEvent[] = [];
      for (const row of candidates.rows) {
        const queue = this.options.route(row.topic);
        const claim = await tx.execute(sql`
          insert into platform_events.outbox_deliveries (tenant_id, outbox_id, queue, job_id)
          values (${row.tenant_id}, ${row.id}, ${queue ?? '-'}, ${row.id})
          on conflict do nothing
          returning outbox_id`);
        if (claim.rows.length === 0) continue; // another relay owns it
        let jobId: string | null = null;
        if (queue) {
          jobId = await this.options.queue.publish(
            {
              queue,
              id: row.id,
              data: {
                eventId: row.id,
                tenantId: row.tenant_id,
                seq: row.seq,
                topic: row.topic,
                aggregateType: row.aggregate_type,
                aggregateId: row.aggregate_id,
                payload: row.payload,
                occurredAt: row.occurred_at,
              },
            },
            executor,
          );
        }
        relayed.push({ tenantId: row.tenant_id, outboxId: row.id, topic: row.topic, jobId });
      }
      if (this.options.beforeCommit) {
        const pid = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
        await this.options.beforeCommit({ backendPid: Number(pid.rows[0]?.pid), published: relayed.length });
      }
      return relayed;
    });
  }

  async close(): Promise<void> {
    await this.#pool.end();
  }
}
