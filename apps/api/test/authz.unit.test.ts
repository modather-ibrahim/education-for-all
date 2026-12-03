import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Controller, ForbiddenException, Get, Module, NotFoundException, Post, type ExecutionContext } from '@nestjs/common';
import { DiscoveryModule, NestFactory, Reflector } from '@nestjs/core';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import { asTenantId, type UserId } from '@pc/ports';
import { AUTHZ_POLICY_KEY, type RouteAuthzPolicy } from '../src/auth/authz.decorator.js';
import { AuthzGuard } from '../src/auth/authz.guard.js';
import type { LoadedResourceMetadata, ResourcePolicyLoader } from '../src/auth/resource-policy.loader.js';
import { RoutePolicyVerifier } from '../src/auth/route-policy.verifier.js';
import type { ApiConfig } from '../src/config.js';
import type { TenantContext } from '../src/infra/tenant-context.js';

const TENANT_ID = asTenantId('0190f5a0-0000-7000-8000-0000000001a0');
const SCHOOL_A = '0190f5a0-0000-7000-8000-0000000005aa';
const SCHOOL_B = '0190f5a0-0000-7000-8000-0000000005bb';

function makeContext(
  policy: RouteAuthzPolicy | undefined,
  params: Record<string, string> = {},
  method = 'GET',
  body: Record<string, unknown> = {},
): ExecutionContext {
  const handler = () => undefined;
  class DummyController {}
  if (policy) Reflect.defineMetadata(AUTHZ_POLICY_KEY, policy, handler);
  return {
    getHandler: () => handler,
    getClass: () => DummyController,
    switchToHttp: () => ({
      getRequest: () => ({ params, method, body }),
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
  loadedResource?: LoadedResourceMetadata;
}) {
  const schoolId = opts.schoolId === undefined ? SCHOOL_A : opts.schoolId;
  const tenant = {
    principal: () => ({
      userId: 'user-1' as UserId,
      sessionId: 'sess-1',
      email: 'admin@synthetic.test',
      tenantId: TENANT_ID,
      roles: opts.roles,
      memberships: opts.roles.map((r, idx) => ({ id: `m-${idx}`, role: r, schoolId, assuranceLevel: 0 })),
      assuranceLevel: 0 as const,
      hasMfa: opts.hasMfa ?? true,
      stepUpVerifiedAt: opts.stepUpVerifiedAt,
      enabledModules: opts.enabledModules ?? ['config', 'tenancy', 'iam', 'authz', 'reports', 'hub', 'academic', 'attendance', 'wellbeing'],
      entitlements: opts.enabledModules ?? ['config', 'tenancy', 'iam', 'authz', 'reports', 'hub', 'academic', 'attendance', 'wellbeing'],
      killSwitches: [],
      mfaRequiredRoleCategories: ['administration', 'finance', 'safeguarding', 'clinic'],
      tenantSchoolIds: [SCHOOL_A, SCHOOL_B],
    }),
    setAuthorizedTargetScope: () => undefined,
  } as unknown as TenantContext;
  const config = { profile: opts.profile ?? 'test' } as ApiConfig;
  const loader = {
    load: async () => opts.loadedResource ?? { exists: false },
  } as unknown as ResourcePolicyLoader;
  return new AuthzGuard(new Reflector(), tenant, config, loader);
}

describe('AuthzGuard, RoutePolicyVerifier & CI Route Policy Guard (B1-B5, R1-R3)', () => {
  it('fails closed when a route has no authorization metadata', async () => {
    const guard = makeGuard({ roles: ['school_admin'] });
    await expect(guard.canActivate(makeContext(undefined))).rejects.toThrow(ForbiddenException);
  });

  it('B1: denies sensitive roles without MFA and denies step-up permissions without recent step-up', async () => {
    const noMfa = makeGuard({ roles: ['school_admin'], hasMfa: false });
    await expect(noMfa.canActivate(makeContext({ mode: 'permission', permission: 'config.settings.view' }))).rejects.toThrow(
      ForbiddenException,
    );

    const mfaNoStepUp = makeGuard({ roles: ['school_admin'], hasMfa: true, stepUpVerifiedAt: undefined });
    await expect(mfaNoStepUp.canActivate(makeContext({ mode: 'permission', permission: 'iam.account.reset_mfa' }))).rejects.toThrow(
      ForbiddenException,
    );
    await expect(mfaNoStepUp.canActivate(makeContext({ mode: 'permission', permission: 'authz.role.create' }))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('B2 & R3: denies campus-scoped admin accessing another school with 404 (no intra-tenant existence oracle)', async () => {
    const guard = makeGuard({ roles: ['school_admin'], schoolId: SCHOOL_A });
    await expect(
      guard.canActivate(makeContext({ mode: 'permission', permission: 'config.settings.view', options: { scopeParam: 'id' } }, { id: SCHOOL_A })),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(makeContext({ mode: 'permission', permission: 'config.settings.view', options: { scopeParam: 'id' } }, { id: SCHOOL_B })),
    ).rejects.toThrow(NotFoundException);
  });

  it('R2: ignores spoofed body.creatorId and requires server-side ResourcePolicyLoader for SOD-1/3', async () => {
    const guardSameCreator = makeGuard({
      roles: ['school_admin'],
      schoolId: SCHOOL_A,
      loadedResource: { exists: true, id: 'excuse-1', campusId: SCHOOL_A, creatorId: 'user-1', state: 'draft' },
    });
    await expect(
      guardSameCreator.canActivate(
        makeContext(
          { mode: 'permission', permission: 'attendance.excuse.approve', options: { resourceLoader: 'document' } },
          { id: 'excuse-1' },
          'POST',
          { creatorId: 'spoofed-other-user' },
        ),
      ),
    ).rejects.toThrow(ForbiddenException);

    const guardMissingCreator = makeGuard({
      roles: ['school_admin'],
      schoolId: SCHOOL_A,
      loadedResource: { exists: true, id: 'excuse-2', campusId: SCHOOL_A, creatorId: undefined, state: 'draft' },
    });
    await expect(
      guardMissingCreator.canActivate(
        makeContext(
          { mode: 'permission', permission: 'attendance.excuse.approve', options: { resourceLoader: 'document' } },
          { id: 'excuse-2' },
          'POST',
          { creatorId: 'spoofed-other-user' },
        ),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('Owner decision: lan allows optional TOTP for RT-02 but denies Vault roles (RT-13/RT-14) without MFA', async () => {
    const lanAdmin = makeGuard({ roles: ['school_admin'], hasMfa: false, profile: 'lan' });
    await expect(lanAdmin.canActivate(makeContext({ mode: 'permission', permission: 'tenancy.student.view' }))).resolves.toBe(true);

    const lanSafeguarding = makeGuard({
      roles: ['RT-13'],
      hasMfa: false,
      stepUpVerifiedAt: new Date(),
      profile: 'lan',
    });
    await expect(
      lanSafeguarding.canActivate(makeContext({ mode: 'permission', permission: 'wellbeing.safeguarding.view' })),
    ).rejects.toThrow(ForbiddenException);
  });

  it('B5 & R2 (runtime): RoutePolicyVerifier throws at NestJS bootstrap when route lacks policy or SOD-1/3 lacks resourceLoader', async () => {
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

    const { RequirePermission } = await import('../src/auth/authz.decorator.js');

    @Controller('sod-unloaded')
    class SodUnloadedController {
      @Post()
      @RequirePermission('attendance.excuse.approve')
      approve() {
        return 'no-loader';
      }
    }

    @Module({
      imports: [DiscoveryModule],
      controllers: [SodUnloadedController],
      providers: [RoutePolicyVerifier],
    })
    class SodUnloadedModule {}

    const sodApp = await NestFactory.create(SodUnloadedModule, new FastifyAdapter(), { logger: false });
    await expect(sodApp.init()).rejects.toThrow(/SOD-1\/3 route must declare a server-side resourceLoader/);
    await sodApp.close();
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

  it('M-3: HKDF blindIndexValue produces distinct tenant-isolated digests for the same identity number', async () => {
    const { blindIndexValue, decryptSensitiveString, encryptSensitiveString } = await import('../src/auth/totp.js');
    const secret = 'synthetic-secret-0123456789abcdef';
    const digestA = blindIndexValue('784-1990-1234567-1', secret, '0190f5a0-0000-7000-8000-0000000001a0');
    const digestB = blindIndexValue('784-1990-1234567-1', secret, '0190f5a0-0000-7000-8000-0000000002b0');
    expect(digestA).not.toBe(digestB);
    expect(digestA).toHaveLength(64);
    expect(digestB).toHaveLength(64);

    const ctA = encryptSensitiveString('784-1990-1234567-1', secret, 'pc:tenancy:identity_doc:aes-256-gcm:v1', TENANT_ID);
    expect(decryptSensitiveString(ctA, secret, 'pc:tenancy:identity_doc:aes-256-gcm:v1', TENANT_ID)).toBe('784-1990-1234567-1');
    expect(() =>
      decryptSensitiveString(ctA, secret, 'pc:iam:totp:aes-256-gcm:v1', TENANT_ID),
    ).toThrow();
  });
});
