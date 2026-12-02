import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';

/** PostgreSQL image used by every integration test and by the deploy profiles. */
export const POSTGRES_IMAGE = 'postgres:18';

/** Synthetic, test-only passwords (never used outside ephemeral containers). */
export const TEST_ROLE_PASSWORDS = {
  migrator: 'test-migrator',
  app: 'test-app',
  relay: 'test-relay',
  worker: 'test-worker',
  auth: 'test-auth',
} as const;

export interface TestDatabase {
  readonly superuserUrl: string;
  readonly database: string;
  readonly container: StartedPostgreSqlContainer;
  url(role: string, password: string): string;
  stop(): Promise<void>;
}

/** Starts a real PostgreSQL container (Testcontainers). */
export async function startPostgres(): Promise<TestDatabase> {
  const container = await new PostgreSqlContainer(POSTGRES_IMAGE)
    .withDatabase('platform')
    .withUsername('postgres')
    .withPassword('postgres')
    .start();
  const superuserUrl = container.getConnectionUri();
  return {
    superuserUrl,
    database: 'platform',
    container,
    url(role, password) {
      const u = new URL(superuserUrl);
      u.username = role;
      u.password = password;
      return u.toString();
    },
    async stop() {
      await container.stop();
    },
  };
}

export const SYNTHETIC = {
  /** Fixed synthetic tenants used across suites. */
  tenantA: '0190f5a0-0000-7000-8000-00000000000a',
  tenantB: '0190f5a0-0000-7000-8000-00000000000b',
} as const;
