import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { sql, verifyAuditChain } from '@pc/db';
import { newId } from '@pc/ports';
import { RequirePermission } from '../auth/authz.decorator.js';
import {
  AuditChainVerifyResponseDto,
  CreateSupportGrantRequestDto,
  SupportGrantListResponseDto,
  SupportGrantResponseDto,
} from '../dto.js';
import { TenantContext } from '../infra/tenant-context.js';

const FORBIDDEN_SUPPORT_MODULES = new Set(['wellbeing']);
const MAX_SUPPORT_HOURS = 72;

@ApiTags('trust')
@ApiCookieAuth()
@Controller({ path: 'trust', version: '1' })
export class TrustController {
  constructor(@Inject(TenantContext) private readonly tenant: TenantContext) {}

  /** FS-TRU-06: School admin approves time-bounded (<=72h), Vault-free support access. */
  @Post('support-access')
  @RequirePermission('trust.support_access.approve')
  @HttpCode(201)
  @ZodResponse({ status: 201, type: SupportGrantResponseDto })
  async createSupportGrant(@Body() body: CreateSupportGrantRequestDto) {
    if (body.durationHours > MAX_SUPPORT_HOURS) {
      throw new UnprocessableEntityException('trust.support_access_duration_exceeded');
    }
    if (body.modules.some((m) => FORBIDDEN_SUPPORT_MODULES.has(m.toLowerCase()))) {
      throw new UnprocessableEntityException('trust.support_access_vault_forbidden');
    }

    const p = this.tenant.principal();
    const id = newId();
    const validUntil = new Date(Date.now() + body.durationHours * 3600_000);

    await this.tenant.transaction(async (tx) => {
      const supportMember = (
        await tx.execute<{ id: string }>(
          sql`select id from core_tenancy.memberships where user_id = ${body.supportUserId} and status = 'active' limit 1`,
        )
      ).rows[0];
      if (!supportMember) throw new NotFoundException('resource.not_found');

      const modulesSql = sql.join(
        body.modules.map((m) => sql`${m}`),
        sql`, `,
      );
      await tx.execute(sql`
        insert into core_tenancy.support_access_grants
          (tenant_id, id, support_user_id, requested_by, approved_by, status, modules, reason, valid_until, created_by)
        values
          ((select app.require_tenant()), ${id}, ${body.supportUserId}, ${body.supportUserId}, ${p.userId},
           'active', ARRAY[${modulesSql}]::text[], ${body.reason}, ${validUntil.toISOString()}::timestamptz, ${p.userId})
      `);

      const auditData = JSON.stringify({
        supportUserId: body.supportUserId,
        modules: body.modules,
        durationHours: body.durationHours,
        reason: body.reason,
      });
      await tx.execute(sql`
        insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
        values ((select app.require_tenant()), ${newId()}, ${p.userId}, 'trust.support_access.approved', ${id}, ${auditData}::jsonb)
      `);
    });

    return {
      id,
      supportUserId: body.supportUserId,
      approvedBy: p.userId,
      status: 'active' as const,
      modules: [...body.modules],
      reason: body.reason,
      validUntil: validUntil.toISOString(),
    };
  }

  /** Visible school log of support access grants (FS-TRU-06). */
  @Get('support-access')
  @RequirePermission('authz.assignment.view')
  @ZodResponse({ type: SupportGrantListResponseDto })
  async listSupportGrants() {
    const rows = await this.tenant.transaction(async (tx) =>
      (
        await tx.execute<{
          id: string;
          support_user_id: string;
          approved_by: string;
          status: 'active' | 'revoked' | 'expired';
          modules: string[];
          reason: string;
          valid_until: Date;
          revoked_at: Date | null;
        }>(sql`
          select id, support_user_id, approved_by, status, modules, reason, valid_until, revoked_at
          from core_tenancy.support_access_grants
          order by created_at desc
        `)
      ).rows,
    );

    return {
      grants: rows.map((r) => ({
        id: r.id,
        supportUserId: r.support_user_id,
        approvedBy: r.approved_by,
        status: r.status,
        modules: [...r.modules],
        reason: r.reason,
        validUntil: new Date(r.valid_until).toISOString(),
        ...(r.revoked_at ? { revokedAt: new Date(r.revoked_at).toISOString() } : {}),
      })),
    };
  }

  @Post('support-access/:id/revoke')
  @RequirePermission('trust.support_access.archive', {
    resourceLoader: 'support_grant',
    resourceIdParam: 'id',
  })
  @HttpCode(200)
  @ZodResponse({ status: 200, type: SupportGrantResponseDto })
  async revokeSupportGrant(@Param('id', new ParseUUIDPipe()) id: string) {
    const p = this.tenant.principal();
    const row = await this.tenant.transaction(async (tx) => {
      const updated = (
        await tx.execute<{
          id: string;
          support_user_id: string;
          approved_by: string;
          status: 'active' | 'revoked' | 'expired';
          modules: string[];
          reason: string;
          valid_until: Date;
          revoked_at: Date | null;
        }>(sql`
          update core_tenancy.support_access_grants
          set status = 'revoked', revoked_at = now(), updated_at = now()
          where id = ${id}
          returning id, support_user_id, approved_by, status, modules, reason, valid_until, revoked_at
        `)
      ).rows[0];
      if (!updated) throw new NotFoundException('resource.not_found');

      await tx.execute(sql`
        insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
        values ((select app.require_tenant()), ${newId()}, ${p.userId}, 'trust.support_access.revoked', ${id}, '{}'::jsonb)
      `);
      return updated;
    });

    return {
      id: row.id,
      supportUserId: row.support_user_id,
      approvedBy: row.approved_by,
      status: row.status,
      modules: [...row.modules],
      reason: row.reason,
      validUntil: new Date(row.valid_until).toISOString(),
      ...(row.revoked_at ? { revokedAt: new Date(row.revoked_at).toISOString() } : {}),
    };
  }

  /** Verifies integrity of the tenant's hash-chained audit trail (`NFR-AUD-01..06`). */
  @Get('audit/verify')
  @RequirePermission('trust.audit.view')
  @ZodResponse({ type: AuditChainVerifyResponseDto })
  async verifyAudit() {
    return this.tenant.transaction((tx) => verifyAuditChain(tx));
  }
}
