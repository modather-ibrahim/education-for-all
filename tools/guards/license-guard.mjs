#!/usr/bin/env node
// License guard (T110 §9, C-03 part 2). Fails on forbidden licenses in production dependencies.
//   node tools/guards/license-guard.mjs                 (reads `pnpm licenses list --json --prod`)
//   node tools/guards/license-guard.mjs --report f.json (same format; used by the guard self-test)
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Exactly the T110 §9 allow-list.
const ALLOWED = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD', 'OFL-1.1'];
// T110 §9 "with review" + permissive licences not on the allow-list: reported for owner/legal review, not blocking.
const REVIEW = ['MPL-2.0', 'LGPL-2.1', 'LGPL-3.0', 'EPL-2.0', 'LGPL-2.1-or-later', 'LGPL-3.0-or-later',
  'PSF-2.0', 'Python-2.0', 'BlueOak-1.0.0', 'CC0-1.0', 'CC-BY-4.0', 'Unlicense', 'MIT-0'];
const FORBIDDEN = /AGPL|SSPL|BUSL|Commons-Clause|Elastic-2\.0|UNLICENSED|^UNKNOWN$/i;

const reportIdx = process.argv.indexOf('--report');
const raw = reportIdx > 0
  ? readFileSync(process.argv[reportIdx + 1], 'utf8')
  : execSync('pnpm licenses list --json --prod', { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const report = JSON.parse(raw);

const errors = [];
const review = [];
for (const [license, pkgs] of Object.entries(report)) {
  const names = pkgs.map((p) => `${p.name}@${(p.versions ?? [p.version]).join(',')}`);
  const parts = license.replace(/[()]/g, '').split(/\s+OR\s+/i);
  if (parts.some((p) => ALLOWED.includes(p.trim()))) continue;
  if (FORBIDDEN.test(license)) errors.push(`${license}: ${names.join(', ')}`);
  else if (parts.some((p) => REVIEW.includes(p.trim()))) review.push(`${license}: ${names.join(', ')}`);
  else errors.push(`${license} (not on the allow-list): ${names.join(', ')}`);
}
for (const r of review) console.warn(`LICENSE-GUARD (needs legal review, T110 §9): ${r}`);
for (const e of errors) console.error(`LICENSE-GUARD: forbidden or unknown license ${e}`);
if (errors.length) process.exit(1);
console.log(`LICENSE-GUARD: ok (${Object.values(report).flat().length} production packages)`);
