/** Minimal SQL executor so a publish can join the caller's transaction (outbox relay). */
export interface SqlExecutor {
  executeSql(text: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
}

export interface QueueJob<T extends object = object> {
  readonly queue: string;
  /** Deterministic id (the outbox event id) so a duplicate publish is rejected by the queue itself. */
  readonly id: string;
  readonly data: T;
}

/** Queue port (TADR-06: pg-boss inside PostgreSQL). */
export interface QueuePort {
  publish(job: QueueJob, executor: SqlExecutor): Promise<string | null>;
}
