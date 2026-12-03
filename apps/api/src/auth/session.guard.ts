import { sql, type Database } from '@pc/db';
import { type CanActivate, type ExecutionContext, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { asTenantId, isUuid, type AuthPort } from '@pc/ports';
import type { ApiConfig } from '../config.js';
import { TenantContext, type MembershipRecord } from '../infra/tenant-context.js';
import { AUTH_PORT, CONFIG, DATABASE } from '../tokens.js';
import { AUTHZ_POLICY_KEY, type RouteAuthzPolicy } from './authz.decorator.js';
import { loadTenantPolicyContext } from './tenant-entitlements.js';

export const TENANT_HEADER = 'x-tenant-id';

export function toWebHeaders(raw: FastifyRequest['headers']): Headers {
  const headers = new Headers();
  for (const [k, v] of Object.entries(raw)) {
    if (Array.isArray(v)) for (const item of v) headers.append(k, item);
    else if (v !== undefined) headers.set(k, String(v));
  }
  return headers;
}

/**
 * Authenticates the session (Auth port), resolves the tenant, then VERIFIES membership and tenant
 * entitlements inside the tenant's RLS context. Runs globally (`APP_GUARD`); routes marked
 * `@PublicRoute()` bypass authentication explicitly.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AUTH_PORT) private readonly auth: AuthPort,
    @Inject(DATABASE) private readonly db: Database,
    @Inject(CONFIG) private readonly config: ApiConfig,
    @Inject(TenantContext) private readonly tenant: TenantContext,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const policy = this.reflector.getAllAndOverride<RouteAuthzPolicy | undefined>(AUTHZ_POLICY_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (policy?.mode === 'public') return true;

    const req = context.switchToHttp().getRequest<FastifyRequest>();
    const session = await this.auth.getSession(toWebHeaders(req.headers));
    if (!session) throw new UnauthorizedException('auth.unauthenticated');

    const routed = this.config.profile === 'lan' ? this.config.lanTenantId : req.headers[TENANT_HEADER];
    if (typeof routed !== 'string' || !isUuid(routed)) throw new NotFoundException('auth.not_a_member');
    const tenantId = asTenantId(routed);

    const { memberships, policyCtx, tenantSchoolIds } = await this.db.withTenant(tenantId, async (tx) => {
      const rows = await tx.execute<{ id: string; role: string; school_id: string | null }>(
        sql`select id, role, school_id from core_tenancy.memberships where user_id = ${session.userId}`,
      );
      const mapped: MembershipRecord[] = rows.rows.map((r) => ({ id: r.id, role: r.role, schoolId: r.school_id }));
      const schools = await tx.execute<{ id: string }>(sql`select id from core_tenancy.schools`);
      const ctx = await loadTenantPolicyContext(tx);
      return { memberships: mapped, policyCtx: ctx, tenantSchoolIds: schools.rows.map((s) => s.id) };
    });
    if (memberships.length === 0) throw new NotFoundException('auth.not_a_member');

    this.tenant.setPrincipal({
      userId: session.userId,
      email: session.email,
      tenantId,
      roles: memberships.map((m) => m.role),
      memberships,
      hasMfa: session.mfaVerified ?? false,
      stepUpVerifiedAt: session.stepUpVerifiedAt,
      enabledModules: policyCtx.enabledModules,
      entitlements: policyCtx.entitlements,
      killSwitches: policyCtx.killSwitches,
      mfaRequiredRoleCategories: policyCtx.mfaRequiredRoleCategories,
      tenantSchoolIds,
    });
    return true;
  }
}
