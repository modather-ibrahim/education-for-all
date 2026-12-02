import pg from 'pg';

/**
 * Raw single connection for SECURITY TESTS and admin tooling only. It is exported from `@pc/db/admin`,
 * which the dependency-cruiser rules forbid in application code (apps/*\/src outside tests and CLIs).
 */
export async function withRawClientForTests<T>(url: string, fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}
