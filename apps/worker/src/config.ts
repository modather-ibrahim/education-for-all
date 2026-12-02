import { z } from 'zod';

const Env = z.object({
  PC_PROFILE: z.enum(['demo', 'lan', 'cell', 'test']).default('demo'),
  PC_DB_URL_APP: z.string().url(),
  PC_DB_URL_RELAY: z.string().url(),
  PC_DB_URL_WORKER: z.string().url(),
  PC_DATA_DIR: z.string().min(1),
  PC_RELAY_INTERVAL_MS: z.coerce.number().int().positive().default(500),
});

export interface WorkerConfig {
  readonly profile: 'demo' | 'lan' | 'cell' | 'test';
  readonly appDbUrl: string;
  readonly relayDbUrl: string;
  readonly workerDbUrl: string;
  readonly dataDir: string;
  readonly relayIntervalMs: number;
  /** PDF concurrency: 1 on a small `lan` box, 2 in the cloud. */
  readonly pdfConcurrency: number;
  /** Restart the browser after this many documents (bounded memory on long-running workers). */
  readonly browserRecycleEvery: number;
}

export function pdfConcurrencyFor(profile: WorkerConfig['profile']): number {
  return profile === 'lan' ? 1 : 2;
}

export function loadWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const e = Env.parse(env);
  return {
    profile: e.PC_PROFILE,
    appDbUrl: e.PC_DB_URL_APP,
    relayDbUrl: e.PC_DB_URL_RELAY,
    workerDbUrl: e.PC_DB_URL_WORKER,
    dataDir: e.PC_DATA_DIR,
    relayIntervalMs: e.PC_RELAY_INTERVAL_MS,
    pdfConcurrency: pdfConcurrencyFor(e.PC_PROFILE),
    browserRecycleEvery: 25,
  };
}
