import { sql, type Database } from '@pc/db';
import { type CanActivate, type ExecutionContext, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { asTenantId, isUuid, type AuthPort } from '@pc/ports';
import type { ApiConfig } from '../config.js';
import { TenantContext } from '../infra/tenant-context.js';
import { AUTH_PORT, CONFIG, DATABASE } from '../tokens.js';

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
 * Authenticates the session (Auth port), resolves the tenant, then VERIFIES membership inside the
 * tenant's RLS context. Tenant resolution: `lan` serves exactly one configured tenant; elsewhere the
 * routed tenant (header for MS-00, sub-domain later). A non-member gets 404 (non-disclosure, NFR-SEC-12).
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(AUTH_PORT) private readonly auth: AuthPort,
    @Inject(DATABASE) private readonly db: Database,
    @Inject(CONFIG) private readonly config: ApiConfig,
    @Inject(TenantContext) private readonly tenant: TenantContext,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<FastifyRequest>();
    const session = await this.auth.getSession(toWebHeaders(req.headers));
    if (!session) throw new UnauthorizedException('auth.unauthenticated');

    const routed = this.config.profile === 'lan' ? this.config.lanTenantId : req.headers[TENANT_HEADER];
    if (typeof routed !== 'string' || !isUuid(routed)) throw new NotFoundException('auth.not_a_member');
    const tenantId = asTenantId(routed);

    const roles = await this.db.withTenant(tenantId, async (tx) => {
      const rows = await tx.execute<{ role: string }>(sql`select role from core_tenancy.memberships where user_id = ${session.userId}`);
      return rows.rows.map((r) => r.role);
    });
    if (roles.length === 0) throw new NotFoundException('auth.not_a_member');

    this.tenant.setPrincipal({ userId: session.userId, email: session.email, tenantId, roles });
    return true;
  }
}
