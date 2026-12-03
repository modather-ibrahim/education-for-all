import {
  Body,
  Controller,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { sql } from '@pc/db';
import { newId, type AuthPort, type UserId } from '@pc/ports';
import { AuthenticatedSelfRoute, RequirePermission } from '../auth/authz.decorator.js';
import {
  GuardianAssuranceResponseDto,
  SessionSecurityResponseDto,
  StepUpRequestDto,
  SuspendAccountRequestDto,
  SuspendAccountResponseDto,
  TotpEnrollResponseDto,
  TotpVerifyRequestDto,
  UpdateGuardianAssuranceRequestDto,
} from '../dto.js';
import { TenantContext } from '../infra/tenant-context.js';
import { AUTH_PORT } from '../tokens.js';

@ApiTags('iam')
@ApiCookieAuth()
@Controller({ path: 'iam', version: '1' })
export class IamController {
  constructor(
    @Inject(TenantContext) private readonly tenant: TenantContext,
    @Inject(AUTH_PORT) private readonly auth: AuthPort,
  ) {}

  @Post('mfa/enroll')
  @AuthenticatedSelfRoute()
  @HttpCode(200)
  @ZodResponse({ status: 200, type: TotpEnrollResponseDto })
  async enrollMfa() {
    const p = this.tenant.principal();
    const res = await this.auth.enrollTotp(p.userId);
    await this.tenant.transaction(async (tx) => {
      await tx.execute(sql`
        insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
        values ((select app.require_tenant()), ${newId()}, ${p.userId}, 'iam.mfa.enroll_initiated', ${p.userId}, '{}'::jsonb)
      `);
    });
    return res;
  }

  @Post('mfa/verify')
  @AuthenticatedSelfRoute()
  @HttpCode(200)
  @ZodResponse({ status: 200, type: SessionSecurityResponseDto })
  async verifyMfa(@Body() body: TotpVerifyRequestDto) {
    const p = this.tenant.principal();
    const ok = await this.auth.verifyMfa(p.userId, p.sessionId, body.code);
    if (!ok) throw new UnprocessableEntityException('iam.totp_invalid');
    await this.tenant.transaction(async (tx) => {
      await tx.execute(sql`
        insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
        values ((select app.require_tenant()), ${newId()}, ${p.userId}, 'iam.mfa.verified', ${p.userId}, '{}'::jsonb)
      `);
    });
    return {
      mfaVerified: true,
      ...(p.stepUpVerifiedAt ? { stepUpVerifiedAt: p.stepUpVerifiedAt.toISOString() } : {}),
    };
  }

  @Post('step-up')
  @AuthenticatedSelfRoute()
  @HttpCode(200)
  @ZodResponse({ status: 200, type: SessionSecurityResponseDto })
  async stepUp(@Body() body: StepUpRequestDto) {
    const p = this.tenant.principal();
    const ok = await this.auth.verifyStepUp(p.userId, p.sessionId, {
      password: body.password,
      totpCode: body.totpCode,
    });
    if (!ok) throw new UnauthorizedException('iam.step_up_invalid');
    const now = new Date();
    await this.tenant.transaction(async (tx) => {
      await tx.execute(sql`
        insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
        values ((select app.require_tenant()), ${newId()}, ${p.userId}, 'iam.step_up.verified', ${p.userId}, '{}'::jsonb)
      `);
    });
    return {
      mfaVerified: p.hasMfa,
      stepUpVerifiedAt: now.toISOString(),
    };
  }

  /** FS-IAM-02 / AC-004: suspends membership + identity and revokes all sessions on the very next request. */
  @Post('accounts/:userId/suspend')
  @RequirePermission('iam.account.suspend', {
    targetUserParam: 'userId',
    resourceLoader: 'user',
    resourceIdParam: 'userId',
  })
  @HttpCode(200)
  @ZodResponse({ status: 200, type: SuspendAccountResponseDto })
  async suspendAccount(@Param('userId') targetUserId: string, @Body() body: SuspendAccountRequestDto) {
    const p = this.tenant.principal();
    await this.tenant.transaction(async (tx, scope) => {
      const targetRoles = (
        await tx.execute<{ role: string }>(
          sql`select role from core_tenancy.memberships where user_id = ${targetUserId} and status = 'active'`,
        )
      ).rows;
      if (targetRoles.length === 0) throw new NotFoundException('resource.not_found');

      const isAdminTarget = targetRoles.some((r) => r.role === 'school_admin' || r.role === 'RT-02');
      if (isAdminTarget) {
        const countRow = (
          await tx.execute<{ c: string }>(
            sql`select count(distinct user_id)::text as c
                from core_tenancy.memberships
                where status = 'active' and role in ('school_admin', 'RT-02')`,
          )
        ).rows[0];
        if (Number(countRow?.c ?? 0) <= 1) {
          throw new UnprocessableEntityException('iam.last_admin_lockout');
        }
      }

      await tx.execute(sql`
        update core_tenancy.memberships
        set status = 'suspended', suspended_at = now(), suspended_reason = ${body.reason}, updated_at = now()
        where user_id = ${targetUserId} and status = 'active'
      `);

      const auditData = JSON.stringify({ reason: body.reason });
      await tx.execute(sql`
        insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
        values ((select app.require_tenant()), ${newId()}, ${p.userId}, 'iam.account.suspended', ${targetUserId}, ${auditData}::jsonb)
      `);

      scope.emit({
        topic: 'membership.suspended',
        aggregateType: 'membership',
        aggregateId: targetUserId,
        payload: { userId: targetUserId, reason: body.reason },
      });
    });

    await this.auth.suspendUser(targetUserId as UserId, body.reason);
    return { userId: targetUserId, status: 'suspended' as const };
  }

  /** T100 §2.3 (GAL-0..3): updates guardian assurance level under step-up and campus RLS scope. */
  @Post('guardians/:userId/assurance')
  @RequirePermission('tenancy.guardianship.manage', {
    targetUserParam: 'userId',
    resourceLoader: 'user',
    resourceIdParam: 'userId',
  })
  @HttpCode(200)
  @ZodResponse({ status: 200, type: GuardianAssuranceResponseDto })
  async updateGuardianAssurance(@Param('userId') targetUserId: string, @Body() body: UpdateGuardianAssuranceRequestDto) {
    const p = this.tenant.principal();
    await this.tenant.transaction(async (tx) => {
      const updated = (
        await tx.execute<{ id: string }>(sql`
          update core_tenancy.memberships
          set assurance_level = ${body.assuranceLevel}, updated_at = now()
          where user_id = ${targetUserId} and status = 'active'
          returning id
        `)
      ).rows;
      if (updated.length === 0) throw new NotFoundException('resource.not_found');

      const auditData = JSON.stringify({ assuranceLevel: body.assuranceLevel, evidenceRef: body.evidenceRef });
      await tx.execute(sql`
        insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
        values ((select app.require_tenant()), ${newId()}, ${p.userId}, 'trust.guardian_assurance.updated',
                ${targetUserId}, ${auditData}::jsonb)
      `);
    });
    return { userId: targetUserId, assuranceLevel: body.assuranceLevel };
  }
}
