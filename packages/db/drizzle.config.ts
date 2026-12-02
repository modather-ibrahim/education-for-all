import { defineConfig } from 'drizzle-kit';

// Migrations are GENERATED, reviewed and committed, then applied by `@pc/db/admin` as `migrator_role`.
// The kit's schema-push command is forbidden (tools/guards/static-guards.mjs): RLS, FORCE ROW LEVEL SECURITY,
// grants and triggers live in hand-written SQL migrations that `push` would silently skip.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './migrations',
  strict: true,
  verbose: true,
});
