import { sql, type Database } from '@pc/db';
import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { getRoleTemplate, resolveTemplateId, type SupportGrant } from '@pc/authz';
import { asTenantId, isUuid, type AuthPort } from '@pc/ports';
import type { ApiConfig } from '../config.js';
import { TenantContext, type MembershipRecord } from '../infra/tenant-context.js';
import { AUTH_PORT, CONFIG, DATABASE } from '../tokens.js';
import { AUTHZ_POLICY_KEY, type RouteAuthzPolicy } from './authz.decorator.js';
import { loadTenantPolicyContext } from './tenant-entitlements.js';

export const TENANT_HEADER = 'x-tenant-id';

const SENSITIVE_IDLE_LIMIT_MS = 30 * 60_000;
const STANDARD_IDLE_LIMIT_MS = 8 * 60 * 60_000;

export function toWebHeaders(raw: FastifyRequest['headers']): Headers {
  const headers = new Headers();
  for (const [k, v] of Object.entries(raw)) {
    if (Array.isArray(v)) for (const item of v) headers.append(k, item);
    else if (v !== undefined) headers.set(k, String(v));
  }
  return headers;
}

function extractSubdomain(hostHeader: unknown): string | undefined {
  if (typeof hostHeader !== 'string') return undefined;
  const hostname = hostHeader.split(':')[0]?.trim().toLowerCase() ?? '';
  if (!hostname || hostname === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':')) {
    return undefined;
  }
  const parts = hostname.split('.');
  if (parts.length < 3) return undefined;
  return parts[0] || undefined;
}

/**
 * Authenticates the session (Auth port), resolves the tenant via BFF subdomain (`cell`/`demo`),
 * device-bound config (`lan`), or test header (`test`), enforces next-request revocation + idle
 * timeouts (`NFR-SEC-03` / `AC-004`), and loads active memberships & support grants under RLS.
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

    const routedTenant = await this.resolveTenantId(req);
    if (!routedTenant || !isUuid(routedTenant)) throw new NotFoundException('auth.not_a_member');
    const tenantId = asTenantId(routedTenant);

    if (session.boundTenantId && session.boundTenantId !== tenantId) {
      throw new NotFoundException('auth.not_a_member');
    }

    const { memberships, policyCtx, tenantSchoolIds, supportGrant } = await this.db.withTenant(tenantId, async (tx) => {
      const rows = await tx.execute<{ id: string; role: string; school_id: string | null; assurance_level: number }>(
        sql`select id, role, school_id, assurance_level
            from core_tenancy.memberships
            where user_id = ${session.userId} and status = 'active'
            order by id asc`,
      );
      const mapped: MembershipRecord[] = rows.rows.map((r) => ({
        id: r.id,
        role: r.role,
        schoolId: r.school_id,
        assuranceLevel: Number(r.assurance_level ?? 0),
      }));

      const schools = await tx.execute<{ id: string }>(sql`select id from core_tenancy.schools order by id asc`);
      const ctx = await loadTenantPolicyContext(tx);

      let loadedSupportGrant: SupportGrant | undefined;
      if (mapped.some((m) => resolveTemplateId(m.role) === 'RT-P2')) {
        const sgRow = (
          await tx.execute<{
            id: string;
            modules: string[];
            valid_until: Date;
            revoked_at: Date | null;
          }>(sql`
            select id, modules, valid_until, revoked_at
            from core_tenancy.support_access_grants
            where support_user_id = ${session.userId}
              and status = 'active'
              and revoked_at is null
              and valid_until > now()
            order by valid_until desc
            limit 1
          `)
        ).rows[0];
        if (sgRow) {
          loadedSupportGrant = {
            id: sgRow.id,
            tenantId,
            approvedBySchoolAdmin: true,
            modules: sgRow.modules,
            validUntil: new Date(sgRow.valid_until),
            revoked: sgRow.revoked_at !== null,
          };
        }
      }

      return {
        memberships: mapped,
        policyCtx: ctx,
        tenantSchoolIds: schools.rows.map((s) => s.id),
        supportGrant: loadedSupportGrant,
      };
    });

    if (memberships.length === 0) throw new NotFoundException('auth.not_a_member');

    const hasSensitiveRole = memberships.some((m) => {
      const tid = resolveTemplateId(m.role);
      const tpl = tid ? getRoleTemplate(tid) : undefined;
      return tpl?.requiresMfa === 'required';
    });
    const idleLimitMs = hasSensitiveRole ? SENSITIVE_IDLE_LIMIT_MS : STANDARD_IDLE_LIMIT_MS;
    if (session.lastActivityAt && Date.now() - session.lastActivityAt.getTime() > idleLimitMs) {
      await this.auth.revokeSession(session.sessionId);
      throw new UnauthorizedException('auth.session_idle_expired');
    }

    if (!session.boundTenantId) {
      await this.auth.bindSessionTenant(session.sessionId, tenantId);
    }
    await this.auth.touchSessionActivity(session.sessionId);

    const assuranceLevel = Math.min(
      3,
      Math.max(0, memberships.reduce<number>((max, m) => Math.max(max, m.assuranceLevel), 0)),
    ) as 0 | 1 | 2 | 3;

    this.tenant.setPrincipal({
      userId: session.userId,
      sessionId: session.sessionId,
      email: session.email,
      tenantId,
      roles: memberships.map((m) => m.role),
      memberships,
      assuranceLevel,
      hasMfa: session.mfaVerified ?? false,
      stepUpVerifiedAt: session.stepUpVerifiedAt,
      supportGrant,
      enabledModules: policyCtx.enabledModules,
      entitlements: policyCtx.entitlements,
      killSwitches: policyCtx.killSwitches,
      mfaRequiredRoleCategories: policyCtx.mfaRequiredRoleCategories,
      tenantSchoolIds,
    });
    return true;
  }

  private async resolveTenantId(req: FastifyRequest): Promise<string | undefined> {
    if (this.config.profile === 'lan') return this.config.lanTenantId;

    const subdomain = extractSubdomain(req.headers.host);
    if (subdomain) {
      const resolved = await this.db.resolveTenantBySubdomain(subdomain);
      return resolved ?? undefined;
    }

    // Outside `lan`, raw x-tenant-id is ONLY permitted in the synthetic integration `test` profile.
    if (this.config.profile === 'test') {
      const hdr = req.headers[TENANT_HEADER];
      return typeof hdr === 'string' ? hdr : undefined;
    }
    return undefined;
  }
}
