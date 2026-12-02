#!/usr/bin/env node
// Verifies every API route handler declares a closed-catalog authorization policy (T100 FS-AZ-05 / AZT-42).
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isKnownPermission, PERMISSIONS } from '../../packages/authz/dist/src/index.js';

const ROUTE_DECORATOR = /@(Get|Post|Put|Patch|Delete)\s*\(/;
const POLICY_DECORATOR = /@(PublicRoute|AuthenticatedSelfRoute)\s*\(\s*\)|@RequirePermission\s*\(\s*['"]([^'"]+)['"]\s*\)/;

export function checkControllersDirectory(dir, checkPermission = isKnownPermission) {
  const violations = [];
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.controller.ts'))
    .sort();

  for (const file of files) {
    const fullPath = join(dir, file);
    const content = readFileSync(fullPath, 'utf8');
    const lines = content.split(/\r?\n/);
    const hasAuthzGuard = /@UseGuards\([^)]*\bAuthzGuard\b/.test(content);
    let requiresGuard = false;

    for (let i = 0; i < lines.length; i += 1) {
      if (!ROUTE_DECORATOR.test(lines[i])) continue;
      let start = i;
      while (start > 0 && /^\s*@/.test(lines[start - 1])) start -= 1;
      let end = i;
      while (end + 1 < lines.length && /^\s*@/.test(lines[end + 1])) end += 1;
      const block = lines.slice(start, end + 1).join('\n');
      const match = POLICY_DECORATOR.exec(block);
      if (!match) {
        violations.push(`${file}:${i + 1}: route lacks @PublicRoute(), @AuthenticatedSelfRoute(), or @RequirePermission(...)`);
        continue;
      }
      if (match[1] === 'PublicRoute') continue;
      requiresGuard = true;
      if (match[2] && !checkPermission(match[2])) {
        violations.push(`${file}:${i + 1}: permission "${match[2]}" is not in the closed @pc/authz catalog`);
      }
    }

    if (requiresGuard && !hasAuthzGuard) {
      violations.push(`${file}: protected routes require @UseGuards(..., AuthzGuard)`);
    }
  }

  return { filesCount: files.length, violations };
}

if (process.argv[1]?.endsWith('authz-routes-guard.mjs')) {
  const targetDir = process.argv[2] ? resolve(process.argv[2]) : resolve('apps/api/src/controllers');
  const { filesCount, violations } = checkControllersDirectory(targetDir, isKnownPermission);
  for (const v of violations) console.error(`AUTHZ-ROUTES-GUARD: ${v}`);
  if (violations.length > 0) process.exit(1);
  console.log(`AUTHZ-ROUTES-GUARD: ok (${filesCount} controllers verified against ${PERMISSIONS.length} closed permissions)`);
}
