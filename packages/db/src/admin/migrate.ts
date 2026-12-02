import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { PgBoss } from 'pg-boss';
import { PGBOSS_SCHEMA, QUEUES } from '../queue/pgboss.js';
import { ROLES } from './bootstrap.js';

export const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../migrations', import.meta.url));

/** Applies the committed SQL migrations as migrator_role (the owner of every table). */
export async function runMigrations(migratorUrl: string): Promise<void> {
  const pool = new pg.Pool({ connectionString: migratorUrl, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_FOLDER, migrationsSchema: 'drizzle' });
  } finally {
    await pool.end();
  }
}

/**
 * Installs the pg-boss schema and queues as migrator_role, then grants the relay and the job worker
 * what they need. app_role receives NOTHING on pgboss: it cannot publish jobs directly.
 */
export async function installQueue(migratorUrl: string): Promise<void> {
  const boss = new PgBoss({ connectionString: migratorUrl, schema: PGBOSS_SCHEMA, migrate: true, createSchema: true, supervise: false, schedule: false });
  boss.on('error', () => undefined);
  await boss.start();
  for (const name of Object.values(QUEUES)) await boss.createQueue(name, { retryLimit: 5, retryBackoff: true });
  await boss.stop({ graceful: false });

  const client = new pg.Client({ connectionString: migratorUrl });
  await client.connect();
  try {
    const roles = `${ROLES.relay}, ${ROLES.worker}`;
    await client.query(`GRANT USAGE ON SCHEMA ${PGBOSS_SCHEMA} TO ${roles}`);
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${PGBOSS_SCHEMA} TO ${roles}`);
    await client.query(`GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA ${PGBOSS_SCHEMA} TO ${roles}`);
    await client.query(`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA ${PGBOSS_SCHEMA} TO ${roles}`);
    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA ${PGBOSS_SCHEMA} GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${roles}`);
    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA ${PGBOSS_SCHEMA} GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO ${roles}`);
    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA ${PGBOSS_SCHEMA} GRANT EXECUTE ON FUNCTIONS TO ${roles}`);
  } finally {
    await client.end();
  }
}

/** Full database provisioning used by installers and integration tests: roles → migrations → queue. */
export async function provisionDatabase(
  superuserUrl: string,
  passwords: import('./bootstrap.js').RolePasswords,
): Promise<{ urls: Record<import('./bootstrap.js').RoleKey, string> }> {
  const { bootstrapCluster } = await import('./bootstrap.js');
  const database = new URL(superuserUrl).pathname.slice(1);
  await bootstrapCluster(superuserUrl, database, passwords);
  const url = (role: string, password: string) => {
    const u = new URL(superuserUrl);
    u.username = role;
    u.password = password;
    return u.toString();
  };
  const urls = {
    migrator: url(ROLES.migrator, passwords.migrator),
    app: url(ROLES.app, passwords.app),
    relay: url(ROLES.relay, passwords.relay),
    worker: url(ROLES.worker, passwords.worker),
    auth: url(ROLES.auth, passwords.auth),
  };
  await runMigrations(urls.migrator);
  await installQueue(urls.migrator);
  return { urls };
}
