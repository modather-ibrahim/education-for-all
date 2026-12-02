import pg from 'pg';
import { PGBOSS_SCHEMA } from '../queue/pgboss.js';
import { ROLES } from './bootstrap.js';

const SYSTEM_SCHEMAS = ['pg_catalog', 'information_schema', 'pg_toast'];

/**
 * Database security guard run in CI against a freshly migrated database (MS-00 §1).
 * Returns the list of violations; an empty list means the guard passes.
 */
export async function checkDatabaseSecurity(url: string): Promise<string[]> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const violations: string[] = [];
  try {
    // 1. Nobody but a superuser may hold BYPASSRLS; platform roles may be neither.
    const bypass = await client.query<{ rolname: string; rolsuper: boolean }>(
      `select rolname, rolsuper from pg_roles where rolbypassrls and rolname !~ '^pg_'`,
    );
    for (const r of bypass.rows) {
      if (!r.rolsuper) violations.push(`role ${r.rolname} has BYPASSRLS`);
    }
    const platform = await client.query<{ rolname: string; rolsuper: boolean; rolbypassrls: boolean; rolcreaterole: boolean }>(
      `select rolname, rolsuper, rolbypassrls, rolcreaterole from pg_roles where rolname = any($1)`,
      [Object.values(ROLES)],
    );
    for (const r of platform.rows) {
      if (r.rolsuper) violations.push(`platform role ${r.rolname} is SUPERUSER`);
      if (r.rolbypassrls) violations.push(`platform role ${r.rolname} has BYPASSRLS`);
      if (r.rolcreaterole) violations.push(`platform role ${r.rolname} has CREATEROLE`);
    }

    // 2. The application role owns nothing (otherwise it could disable RLS on its tables).
    const owned = await client.query<{ rel: string }>(
      `select n.nspname || '.' || c.relname as rel from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where pg_get_userbyid(c.relowner) = any($1) and c.relkind in ('r','p','v','m','S')`,
      [[ROLES.app, ROLES.relay, ROLES.worker, ROLES.auth]],
    );
    for (const r of owned.rows) violations.push(`runtime role owns ${r.rel}`);

    // 3. Tenant tables: RLS enabled AND forced AND at least one policy. 4. Others must be exempted.
    const tables = await client.query<{
      schema: string; name: string; has_tenant: boolean; rls: boolean; force: boolean; policies: number; exempt: boolean;
    }>(
      `select n.nspname as schema, c.relname as name,
              exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped) as has_tenant,
              c.relrowsecurity as rls, c.relforcerowsecurity as force,
              (select count(*)::int from pg_policy p where p.polrelid = c.oid) as policies,
              exists (select 1 from app.rls_exemptions e where e.table_schema = n.nspname and e.table_name in (c.relname, '*')) as exempt
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where c.relkind in ('r','p') and not c.relispartition and n.nspname <> all($1) and n.nspname !~ '^pg_temp'`,
      [SYSTEM_SCHEMAS],
    );
    for (const t of tables.rows) {
      const rel = `${t.schema}.${t.name}`;
      if (t.has_tenant) {
        if (!t.rls) violations.push(`${rel} has tenant_id but RLS is not enabled`);
        if (!t.force) violations.push(`${rel} has tenant_id but RLS is not FORCED`);
        if (t.policies === 0) violations.push(`${rel} has tenant_id but no policy`);
      } else if (!t.exempt) {
        violations.push(`${rel} has no tenant_id and is not registered in app.rls_exemptions`);
      }
    }

    // 5. app_role cannot touch the queue: events reach pg-boss only through the outbox relay.
    const boss = await client.query<{ rel: string }>(
      `select n.nspname || '.' || c.relname as rel from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = $1 and c.relkind in ('r','p')
         and (has_table_privilege($2, c.oid, 'INSERT') or has_table_privilege($2, c.oid, 'SELECT')
              or has_table_privilege($2, c.oid, 'UPDATE') or has_table_privilege($2, c.oid, 'DELETE'))`,
      [PGBOSS_SCHEMA, ROLES.app],
    );
    for (const r of boss.rows) violations.push(`${ROLES.app} has privileges on ${r.rel}`);

    // 6. The outbox is append-only for everyone at the privilege level too.
    const outboxPrivs = await client.query<{ role: string; priv: string }>(
      `select r.role, p.priv from unnest($1::text[]) r(role) cross join unnest(array['UPDATE','DELETE','TRUNCATE']) p(priv)
       where has_table_privilege(r.role, 'platform_events.outbox', p.priv)`,
      [[ROLES.app, ROLES.relay, ROLES.worker, ROLES.auth]],
    );
    for (const r of outboxPrivs.rows) violations.push(`${r.role} has ${r.priv} on platform_events.outbox`);
  } finally {
    await client.end();
  }
  return violations;
}
