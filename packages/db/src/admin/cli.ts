/**
 * Installer / CI entry point:
 *   node dist/admin/cli.js bootstrap   (superuser: roles + database grants)
 *   node dist/admin/cli.js migrate     (migrator_role: SQL migrations + pg-boss install)
 *   node dist/admin/cli.js check       (security guard; exit 1 on any violation)
 * Configuration comes from environment variables only (see deploy/.env.example).
 */
import { bootstrapCluster, ROLES, type RolePasswords } from './bootstrap.js';
import { installQueue, runMigrations } from './migrate.js';
import { checkDatabaseSecurity } from './security-check.js';

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`missing environment variable ${name}`);
  return value;
}

function roleUrl(role: string, password: string): string {
  const url = new URL(env('PC_DB_URL'));
  url.username = role;
  url.password = password;
  return url.toString();
}

async function main(command: string | undefined): Promise<void> {
  switch (command) {
    case 'bootstrap': {
      const passwords: RolePasswords = {
        migrator: env('PC_DB_PASSWORD_MIGRATOR'),
        app: env('PC_DB_PASSWORD_APP'),
        relay: env('PC_DB_PASSWORD_RELAY'),
        worker: env('PC_DB_PASSWORD_WORKER'),
        auth: env('PC_DB_PASSWORD_AUTH'),
      };
      const superUrl = env('PC_DB_SUPERUSER_URL');
      await bootstrapCluster(superUrl, new URL(superUrl).pathname.slice(1), passwords);
      return;
    }
    case 'migrate': {
      const url = roleUrl(ROLES.migrator, env('PC_DB_PASSWORD_MIGRATOR'));
      await runMigrations(url);
      await installQueue(url);
      return;
    }
    case 'check': {
      const violations = await checkDatabaseSecurity(roleUrl(ROLES.migrator, env('PC_DB_PASSWORD_MIGRATOR')));
      for (const v of violations) console.error(`RLS-GUARD: ${v}`);
      if (violations.length > 0) process.exitCode = 1;
      else console.log('RLS-GUARD: ok (no BYPASSRLS role, every tenant table forced, app_role isolated from pgboss)');
      return;
    }
    default:
      throw new Error(`unknown command ${command ?? '(none)'}`);
  }
}

main(process.argv[2]).catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
