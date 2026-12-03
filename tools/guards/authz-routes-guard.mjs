#!/usr/bin/env node
// Verifies every NestJS @Controller() route handler across all subdirectories declares a closed-catalog
// authorization policy, and that AppModule enforces AuthzGuard globally (T100 FS-AZ-05 / AZT-42 / B5).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { isKnownPermission, PERMISSIONS } from '../../packages/authz/dist/src/index.js';

const CONTROLLER_DECORATOR = /@Controller\s*\(/;
const ROUTE_DECORATOR = /@(Get|Post|Put|Patch|Delete|All)\s*\(/;
const POLICY_DECORATOR = /@(PublicRoute|AuthenticatedSelfRoute)\s*\(\s*\)|@RequirePermission\s*\(\s*['"]([^'"]+)['"]/;

function collectTsFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !/\.(test|spec)\.ts$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results.sort();
}

export function checkControllersDirectory(rootDir, checkPermission = isKnownPermission) {
  const violations = [];
  const files = collectTsFiles(rootDir);
  let controllerCount = 0;

  for (const fullPath of files) {
    const content = readFileSync(fullPath, 'utf8');
    if (!CONTROLLER_DECORATOR.test(content)) continue;
    controllerCount += 1;
    const rel = relative(rootDir, fullPath).replace(/\\/g, '/');
    const lines = content.split(/\r?\n/);

    for (let i = 0; i < lines.length; i += 1) {
      if (!ROUTE_DECORATOR.test(lines[i])) continue;
      let start = i;
      while (start > 0 && /^\s*@/.test(lines[start - 1])) start -= 1;
      let end = i;
      while (end + 1 < lines.length && /^\s*@/.test(lines[end + 1])) end += 1;
      const block = lines.slice(start, end + 1).join('\n');
      const match = POLICY_DECORATOR.exec(block);
      if (!match) {
        violations.push(`${rel}:${i + 1}: route lacks @PublicRoute(), @AuthenticatedSelfRoute(), or @RequirePermission(...)`);
        continue;
      }
      if (match[2] && !checkPermission(match[2])) {
        violations.push(`${rel}:${i + 1}: permission "${match[2]}" is not in the closed @pc/authz catalog`);
      }
    }
  }

  const appModulePath = join(rootDir, 'app.module.ts');
  if (existsSync(appModulePath)) {
    const appModule = readFileSync(appModulePath, 'utf8');
    if (!/provide:\s*APP_GUARD\s*,\s*useClass:\s*AuthzGuard/.test(appModule)) {
      violations.push('app.module.ts: AuthzGuard must be registered globally via APP_GUARD');
    }
    if (!/provide:\s*APP_GUARD\s*,\s*useClass:\s*SessionGuard/.test(appModule)) {
      violations.push('app.module.ts: SessionGuard must be registered globally via APP_GUARD');
    }
    if (!/\bRoutePolicyVerifier\b/.test(appModule)) {
      violations.push('app.module.ts: RoutePolicyVerifier must be registered as a startup provider');
    }
  }

  return { filesCount: controllerCount, violations };
}

if (process.argv[1]?.endsWith('authz-routes-guard.mjs')) {
  const targetDir = process.argv[2] ? resolve(process.argv[2]) : resolve('apps/api/src');
  const { filesCount, violations } = checkControllersDirectory(targetDir, isKnownPermission);
  for (const v of violations) console.error(`AUTHZ-ROUTES-GUARD: ${v}`);
  if (violations.length > 0) process.exit(1);
  console.log(`AUTHZ-ROUTES-GUARD: ok (${filesCount} controllers scanned recursively against ${PERMISSIONS.length} closed permissions)`);
}
