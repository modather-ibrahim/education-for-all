import pg from 'pg';

/** Login roles of the platform. Names are fixed: migrations grant to them by name. */
export const ROLES = {
  migrator: 'migrator_role',
  app: 'app_role',
  relay: 'outbox_relay',
  worker: 'jobs_worker',
  auth: 'auth_role',
} as const;
export type RoleKey = keyof typeof ROLES;
export type RolePasswords = Record<RoleKey, string>;

/**
 * Cluster-level bootstrap, run ONCE by a superuser (container init / installer), never by the app.
 * Every role is NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB. Only migrator_role may create schemas.
 */
export async function bootstrapCluster(superuserUrl: string, database: string, passwords: RolePasswords): Promise<void> {
  const client = new pg.Client({ connectionString: superuserUrl });
  await client.connect();
  try {
    for (const key of Object.keys(ROLES) as RoleKey[]) {
      const role = ROLES[key];
      const exists = await client.query('select 1 from pg_roles where rolname = $1', [role]);
      const verb = exists.rowCount ? 'ALTER' : 'CREATE';
      const ddl = await client.query<{ q: string }>(
        `select format('${verb} ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION', $1::text, $2::text) as q`,
        [role, passwords[key]],
      );
      await client.query(ddl.rows[0]!.q);
    }
    const q = (sqlText: string, ...idents: string[]) =>
      client.query<{ q: string }>(`select format($1, ${idents.map((_, i) => `$${i + 2}::text`).join(', ')}) as q`, [sqlText, ...idents]).then((r) => client.query(r.rows[0]!.q));
    await q('REVOKE ALL ON DATABASE %I FROM PUBLIC', database);
    for (const role of Object.values(ROLES)) await q('GRANT CONNECT, TEMPORARY ON DATABASE %I TO %I', database, role);
    await q('GRANT CREATE ON DATABASE %I TO %I', database, ROLES.migrator);
    // Short-lived transactions on the request path; a stuck transaction must not hold row locks forever.
    await q("ALTER ROLE %I SET idle_in_transaction_session_timeout = '60s'", ROLES.app);
    await q("ALTER ROLE %I SET idle_in_transaction_session_timeout = '60s'", ROLES.relay);
  } finally {
    await client.end();
  }
}
