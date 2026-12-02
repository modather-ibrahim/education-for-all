import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CATALOG } from './catalog.js';
import { renderCatalogMarkdown } from './docs.js';
import { validateCatalog } from './validate.js';

const DOCS = fileURLToPath(new URL('../../../docs/generated/FLAGS-CATALOG.md', import.meta.url));

const command = process.argv[2];
const rendered = renderCatalogMarkdown(CATALOG);
if (command === 'docs') {
  writeFileSync(DOCS, rendered, 'utf8');
  console.log(`wrote ${DOCS}`);
} else if (command === 'check') {
  const errors = validateCatalog(CATALOG);
  let current = '';
  try {
    current = readFileSync(DOCS, 'utf8');
  } catch {
    errors.push('docs/generated/FLAGS-CATALOG.md is missing (run the docs script)');
  }
  if (current && current !== rendered) errors.push('docs/generated/FLAGS-CATALOG.md is out of date (run the docs script)');
  for (const e of errors) console.error(`CATALOG-GUARD: ${e}`);
  if (errors.length) process.exit(1);
  console.log(`CATALOG-GUARD: ok (${CATALOG.keys.length} keys, ${CATALOG.families.length} star families, docs in sync)`);
} else {
  console.error('usage: cli.ts check|docs');
  process.exit(2);
}
