/**
 * OpenAPI contract guard (MS-00 §5):
 *   tsx src/openapi-cli.ts write   regenerate contracts/openapi.json (approve a contract change)
 *   tsx src/openapi-cli.ts check   fail if the document generated from the Zod contracts differs
 * Nothing connects to a database here: pools are lazy.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApiApp, createDependencies } from './app.factory.js';
import { buildOpenApi } from './openapi.js';

const FILE = fileURLToPath(new URL('../openapi.json', import.meta.url));

const deps = createDependencies({
  profile: 'test',
  appDbUrl: 'postgres://app_role:unused@127.0.0.1:1/none',
  authDbUrl: 'postgres://auth_role:unused@127.0.0.1:1/none',
  authSecret: 'openapi-generation-only-secret-000000',
  publicUrl: 'http://localhost:3000',
  dataDir: '.',
  maxUploadBytes: 1024,
  version: '1.0.0',
  host: '127.0.0.1',
  port: 0,
});
const { app, close } = await createApiApp(deps);
const generated = `${JSON.stringify(buildOpenApi(app, '1.0.0'), null, 2)}\n`;
await close();

if (process.argv[2] === 'write') {
  writeFileSync(FILE, generated, 'utf8');
  console.log(`wrote ${FILE}`);
} else {
  let committed = '';
  try {
    committed = readFileSync(FILE, 'utf8');
  } catch {
    /* missing */
  }
  if (committed !== generated) {
    console.error('OPENAPI-GUARD: apps/api/openapi.json differs from the document generated from the Zod contracts. Review and run `pnpm --filter @pc/api openapi:generate`.');
    process.exit(1);
  }
  console.log('OPENAPI-GUARD: ok (OpenAPI 3.1 contract unchanged)');
}
