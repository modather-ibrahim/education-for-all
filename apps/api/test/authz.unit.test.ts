import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Controller, ForbiddenException, Get, Module, type ExecutionContext } from '@nestjs/common';
import { DiscoveryModule, NestFactory, Reflector } from '@nestjs/core';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import { asTenantId, type UserId } from '@pc/ports';
import { AUTHZ_POLICY_KEY, type RouteAuthzPolicy } from '../src/auth/authz.decorator.js';
import { AuthzGuard } from '../src/auth/authz.guard.js';
import { RoutePolicyVerifier } from '../src/auth/route-policy.verifier.js';
import type { ApiConfig } from '../src/config.js';
import type { TenantContext } from '../src/infra/tenant-context.js';

const TENANT_ID = asTenantId('0190f5a0-0000-7000-8000-0000000001a0');
const SCHOOL_A = '0190f5a0-0000-7000-8000-0000000005aa';
const SCHOOL_B = '0190f5a0-0000-7000-8000-0000000005bb';

function makeContext(policy: RouteAuthzPolicy | undefined, params: Record<string, string> = {}, method = 'GET'): ExecutionContext {
  const handler = () => undefined;
  class DummyController {}
  if (policy) Reflect.defineMetadata(AUTHZ_POLICY_KEY, policy, handler);
  return {
    getHandler: () => handler,
    getClass: () => DummyController,
    switchToHttp: () => ({
      getRequest: () => ({ params, method, body: {} }),
    }),
  } as unknown as ExecutionContext;
}

function makeGuard(opts: {
  roles: readonly string[];
  schoolId?: string | null;
  hasMfa?: boolean;
  stepUpVerifiedAt?: Date;
  profile?: ApiConfig['profile'];
  enabledModules?: readonly string[];
}) {
  const schoolId = opts.schoolId === undefined ? SCHOOL_A : opts.schoolId;
  const tenant = {
    principal: () => ({
      userId: 'user-1' as UserId,
      email: 'admin@synthetic.test',
      tenantId: TENANT_ID,
      roles: opts.roles,
      memberships: opts.roles.map((r, idx) => ({ id: `m-${idx}`, role: r, schoolId })),
      hasMfa: opts.hasMfa ?? true,
      stepUpVerifiedAt: opts.stepUpVerifiedAt,
      enabledModules: opts.enabledModules ?? ['config', 'tenancy', 'iam', 'authz', 'reports', 'hub'],
      entitlements: opts.enabledModules ?? ['config', 'tenancy', 'iam', 'authz', 'reports', 'hub'],
      killSwitches: [],
      tenantSchoolIds: [SCHOOL_A, SCHOOL_B],
    }),
  } as unknown as TenantContext;
  const config = { profile: opts.profile ?? 'test' } as ApiConfig;
  return new AuthzGuard(new Reflector(), tenant, config);
}

describe('AuthzGuard, RoutePolicyVerifier & CI Route Policy Guard (B1-B5)', () => {
  it('fails closed when a route has no authorization metadata', () => {
    const guard = makeGuard({ roles: ['school_admin'] });
    expect(() => guard.canActivate(makeContext(undefined))).toThrow(ForbiddenException);
  });

  it('B1: denies sensitive roles without MFA and denies step-up permissions without recent step-up', () => {
    const noMfa = makeGuard({ roles: ['school_admin'], hasMfa: false });
    expect(() => noMfa.canActivate(makeContext({ mode: 'permission', permission: 'config.settings.view' }))).toThrow(
      ForbiddenException,
    );

    const mfaNoStepUp = makeGuard({ roles: ['school_admin'], hasMfa: true, stepUpVerifiedAt: undefined });
    expect(() => mfaNoStepUp.canActivate(makeContext({ mode: 'permission', permission: 'iam.account.reset_mfa' }))).toThrow(
      ForbiddenException,
    );
    expect(() => mfaNoStepUp.canActivate(makeContext({ mode: 'permission', permission: 'authz.role.create' }))).toThrow(
      ForbiddenException,
    );
  });

  it('B2: denies campus-scoped admin when route requests a different school than stored membership', () => {
    const guard = makeGuard({ roles: ['school_admin'], schoolId: SCHOOL_A });
    expect(guard.canActivate(makeContext({ mode: 'permission', permission: 'config.settings.view', options: { scopeParam: 'id' } }, { id: SCHOOL_A }))).toBe(true);
    expect(() =>
      guard.canActivate(makeContext({ mode: 'permission', permission: 'config.settings.view', options: { scopeParam: 'id' } }, { id: SCHOOL_B })),
    ).toThrow(ForbiddenException);
  });

  it('B5 (runtime): RoutePolicyVerifier throws at NestJS bootstrap when a controller route lacks a policy decorator', async () => {
    @Controller('unprotected')
    class UnprotectedController {
      @Get()
      leak() {
        return 'no-policy';
      }
    }

    @Module({
      imports: [DiscoveryModule],
      controllers: [UnprotectedController],
      providers: [RoutePolicyVerifier],
    })
    class UnprotectedModule {}

    const app = await NestFactory.create(UnprotectedModule, new FastifyAdapter(), { logger: false });
    await expect(app.init()).rejects.toThrow(/RoutePolicyVerifier failed/);
    await app.close();
  });

  it('B5 (CI): recursive authz-routes-guard passes real apps/api/src and rejects nested controllers/admin and *.routes.ts', () => {
    const guardScript = resolve('../../tools/guards/authz-routes-guard.mjs');
    const okOut = execFileSync(process.execPath, [guardScript, join(process.cwd(), 'src')], {
      cwd: resolve('../..'),
      encoding: 'utf8',
    });
    expect(okOut).toContain('AUTHZ-ROUTES-GUARD: ok');

    const dir = mkdtempSync(join(tmpdir(), 'pc-authz-guard-'));
    try {
      mkdirSync(join(dir, 'controllers', 'admin'), { recursive: true });
      writeFileSync(
        join(dir, 'controllers', 'admin', 'leak.ts'),
        `import { Controller, Get } from '@nestjs/common';\n@Controller('admin')\nexport class LeakController {\n  @Get()\n  leak() { return 'nope'; }\n}\n`,
        'utf8',
      );
      expect(() =>
        execFileSync(process.execPath, [guardScript, dir], { cwd: resolve('../..'), encoding: 'utf8', stdio: 'pipe' }),
      ).toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    const dir2 = mkdtempSync(join(tmpdir(), 'pc-authz-routes-'));
    try {
      writeFileSync(
        join(dir2, 'custom.routes.ts'),
        `import { Controller, Post } from '@nestjs/common';\n@Controller('routes')\nexport class CustomRoutes {\n  @Post()\n  mutate() { return 'nope'; }\n}\n`,
        'utf8',
      );
      expect(() =>
        execFileSync(process.execPath, [guardScript, dir2], { cwd: resolve('../..'), encoding: 'utf8', stdio: 'pipe' }),
      ).toThrow();
    } finally {
      rmSync(dir2, { recursive: true, force: true });
    }
  });
});
