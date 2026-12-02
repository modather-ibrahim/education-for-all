#!/usr/bin/env node
// Repository-wide static guards (MS-00 §5). Exit 1 on any violation.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const violations = [];
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' }).split('\n').filter(Boolean);
const read = (f) => {
  try {
    return readFileSync(f, 'utf8');
  } catch {
    return '';
  }
};
const SELF = 'tools/guards/';

// 1. `drizzle-kit push` is forbidden: RLS/FORCE/grants live in reviewed SQL migrations.
for (const f of files.filter((f) => !f.startsWith(SELF) && !f.startsWith('docs/') && /\.(json|ts|mjs|cjs|js|ya?ml|sh)$/.test(f))) {
  if (/drizzle-kit\s+push/.test(read(f))) violations.push(`${f}: uses "drizzle-kit push" (generate + reviewed migrations only)`);
}

// 2. Zod-only contracts: no class-validator / class-transformer anywhere (manifests or lockfile).
for (const f of files.filter((f) => f.endsWith('package.json'))) {
  const pkg = JSON.parse(read(f) || '{}');
  for (const dep of ['class-validator', 'class-transformer']) {
    if (pkg.dependencies?.[dep] || pkg.devDependencies?.[dep]) violations.push(`${f}: depends on ${dep}`);
  }
}
// Installed packages appear as `  class-validator@x.y.z:` in the lockfile (optional peers do not).
if (/^ {2}'?class-(validator|transformer)@/m.test(read('pnpm-lock.yaml'))) violations.push('pnpm-lock.yaml: class-validator/class-transformer is installed');

// 3. Raw database drivers are dependencies of packages/db only.
for (const f of files.filter((f) => f.endsWith('package.json') && f !== 'packages/db/package.json')) {
  const pkg = JSON.parse(read(f) || '{}');
  for (const dep of ['pg', 'postgres']) if (pkg.dependencies?.[dep] || pkg.devDependencies?.[dep]) violations.push(`${f}: depends on raw driver "${dep}"`);
}

// 4. TypeScript strict mode cannot be switched off anywhere.
if (!/"strict":\s*true/.test(read('tsconfig.base.json'))) violations.push('tsconfig.base.json: strict must be true');
for (const f of files.filter((f) => /tsconfig[^/]*\.json$/.test(f))) {
  if (/"(strict|noImplicitAny|strictNullChecks)":\s*false/.test(read(f))) violations.push(`${f}: weakens strict mode`);
}

// 5. Logical CSS only in stylesheets and inline document CSS (RTL/LTR safe).
const PHYSICAL_CSS = /(^|[;{\s])(margin|padding|border)-(left|right)\s*:|(^|[;{\s])(left|right)\s*:|text-align\s*:\s*(left|right)|float\s*:\s*(left|right)/m;
for (const f of files.filter((f) => /^(apps|packages)\/.+\.(css|html)$/.test(f) || f === 'apps/worker/src/pdf/certificate.ts')) {
  if (PHYSICAL_CSS.test(read(f))) violations.push(`${f}: physical CSS property (use margin-inline-*, padding-inline-*, inset-inline-*, text-align: start/end)`);
}

// 6. Line endings are normalised to LF.
if (!/^\*\s+text=auto\s+eol=lf/m.test(read('.gitattributes'))) violations.push('.gitattributes: must normalise "* text=auto eol=lf"');

// 7. No CDN references in shipped sources (lan runs with no internet).
const CDN = /https?:\/\/(fonts\.googleapis|fonts\.gstatic|cdn\.jsdelivr|unpkg\.com|cdnjs\.cloudflare|cdn\.)/;
for (const f of files.filter((f) => /^(apps|packages)\/[^/]+\/(src|index\.html)/.test(f) && !/\.test\.tsx?$/.test(f))) {
  if (CDN.test(read(f))) violations.push(`${f}: references a CDN`);
}

for (const v of violations) console.error(`STATIC-GUARD: ${v}`);
if (violations.length) process.exit(1);
console.log('STATIC-GUARD: ok (no push, Zod-only, driver boundary, strict TS, logical CSS, LF, no CDN)');
