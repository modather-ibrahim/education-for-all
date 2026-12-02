import { PgBoss, type ConstructorOptions, type Job, type WorkOptions } from 'pg-boss';
import type { QueueJob, QueuePort, SqlExecutor } from '@pc/ports';

export const PGBOSS_SCHEMA = 'pgboss';

/** Queues known to the platform. Created by migrator_role at install time (DDL), never at runtime. */
export const QUEUES = {
  documentsRender: 'documents.render',
  platformEvents: 'platform.events',
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export interface BossOptions {
  readonly url: string;
  /** Only the relay process supervises (maintenance); workers never migrate nor supervise. */
  readonly supervise?: boolean;
}

export function createBoss(options: BossOptions): PgBoss {
  const config: ConstructorOptions = {
    connectionString: options.url,
    schema: PGBOSS_SCHEMA,
    migrate: false,
    createSchema: false,
    supervise: options.supervise ?? false,
    schedule: false,
    max: 3,
  };
  return new PgBoss(config);
}

/** QueuePort adapter: publishes through the caller's SQL executor (same transaction as the outbox claim). */
export class PgBossQueue implements QueuePort {
  constructor(private readonly boss: PgBoss) {}

  async publish(job: QueueJob, executor: SqlExecutor): Promise<string | null> {
    return this.boss.send(job.queue, job.data, { id: job.id, db: executor });
  }
}

export type { Job, PgBoss, WorkOptions };
