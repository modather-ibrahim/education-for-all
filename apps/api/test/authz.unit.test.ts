import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { asTenantId, type UserId } from '@pc/ports';
import { AUTHZ_POLICY_KEY, type RouteAuthzPolicy } from '../src/auth/authz.decorator.js';
import { AuthzGuard } from '../src/auth/authz.guard.js';
import type { TenantContext } from '../src/infra/tenant-context.js';

function makeContext(policy: RouteAuthzPolicy | undefined, params: Record<string, string> = {}): ExecutionContext {
  const handler = () => undefined;
  class DummyController {}
  if (policy) Reflect.defineMetadata(AUTHZ_POLICY_KEY, policy, handler);
  return {
    getHandler: () => handler,
    getClass: () => DummyController,
    switchToHttp: () => ({
      getRequest: () => ({ params }),
    }),
  } as unknown as ExecutionContext;
}

function makeGuard(roles: readonly string[]) {
  const tenant = {
    principal: () => ({
      userId: 'user-1' as UserId,
      email: 'admin@synthetic.test',
      tenantId: asTenantId('0190f5a0-0000-7000-8000-0000000001a0'),
      roles,
    }),
  } as unknown as TenantContext;
  return new AuthzGuard(new Reflector(), tenant);
}

describe('AuthzGuard & CI Route Policy Guard (AZT-42)', () => {
  it('fails closed when a route has no authorization metadata', () => {
    const guard = makeGuard(['school_admin']);
    expect(() => guard.canActivate(makeContext(undefined))).toThrow(ForbiddenException);
  });

  it('denies unknown role templates fail-closed', () => {
    const guard = makeGuard(['unknown_role']);
    expect(() => guard.canActivate(makeContext({ mode: 'permission', permission: 'config.settings.view' }))).toThrow(
      ForbiddenException,
    );
  });

  it('allows RT-02 (school_admin) on config.settings.view and denies Vault permission wellbeing.health.view', () => {
    const guard = makeGuard(['school_admin']);
    expect(guard.canActivate(makeContext({ mode: 'permission', permission: 'config.settings.view' }))).toBe(true);
    expect(() => guard.canActivate(makeContext({ mode: 'permission', permission: 'wellbeing.health.view' }))).toThrow(
      ForbiddenException,
    );
  });

  it('allows @PublicRoute() without principal and @AuthenticatedSelfRoute() with principal', () => {
    const noPrincipalGuard = new AuthzGuard(new Reflector(), {
      principal: () => {
        throw new Error('no principal');
      },
    } as unknown as TenantContext);
    expect(noPrincipalGuard.canActivate(makeContext({ mode: 'public' }))).toBe(true);

    const guard = makeGuard(['teacher']);
    expect(guard.canActivate(makeContext({ mode: 'self' }))).toBe(true);
  });

  it('AZT-42: CI route-policy guard passes real controllers and rejects an unguarded route', () => {
    const guardScript = resolve('../../tools/guards/authz-routes-guard.mjs');
    const okOut = execFileSync(process.execPath, [guardScript, join(process.cwd(), 'src/controllers')], {
      cwd: resolve('../..'),
      encoding: 'utf8',
    });
    expect(okOut).toContain('AUTHZ-ROUTES-GUARD: ok');

    const dir = mkdtempSync(join(tmpdir(), 'pc-authz-guard-'));
    try {
      writeFileSync(
        join(dir, 'unguarded.controller.ts'),
        `import { Controller, Get } from '@nestjs/common';\n@Controller('oops')\nexport class OopsController {\n  @Get()\n  leak() { return 'nope'; }\n}\n`,
        'utf8',
      );
      expect(() =>
        execFileSync(process.execPath, [guardScript, dir], { cwd: resolve('../..'), encoding: 'utf8', stdio: 'pipe' }),
      ).toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
