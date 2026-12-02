import pg from 'pg';

/**
 * Connection pool for the identity provider ONLY (TADR-11), bound to `auth_role` and `search_path=core_iam`.
 * `core_iam` tables carry no tenant_id and are explicitly exempt from FORCE RLS (see migration 0003);
 * they are reachable solely through the Auth port adapter (enforced by dependency-cruiser), never by app_role.
 */
export function createIdentityPool(url: string): pg.Pool {
  const pool = new pg.Pool({ connectionString: url, max: 5, application_name: 'identity', options: '-c search_path=core_iam' });
  pool.on('error', () => undefined);
  pool.on('connect', (client) => client.on('error', () => undefined)); // also while checked out // idle-connection termination must not crash the process
  return pool;
}

export type IdentityPool = pg.Pool;
