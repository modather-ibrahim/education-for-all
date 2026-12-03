import {
  Body,
  Controller,
  ForbiddenException,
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
import { resolveTemplateId, roleNamesForTemplates } from '@pc/authz';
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

const STEP_UP_MAX_AGE_MS = 15 * 60_000;

/**
 * Administrator classification for the last-admin guard (DI-11, F-M4): by role TEMPLATE, never by the
 * literal stored string, so aliases (`tenant_admin`, `school_admin`) and template ids are treated alike.
 */
const ADMIN_ROLE_NAMES = roleNamesForTemplates(['RT-01', 'RT-02']);
const isGroupAdmin = (role: string) => resolveTemplateId(role) === 'RT-01';
const isSchoolAdmin = (role: string) => resolveTemplateId(role) === 'RT-02';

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
    const alreadyEnabled = await this.auth.hasTotpEnabled(p.userId);
    if (alreadyEnabled) {
      const hasRecentStepUp =
        p.hasMfa && p.stepUpVerifiedAt !== undefined && Date.now() - p.stepUpVerifiedAt.getTime() <= STEP_UP_MAX_AGE_MS;
      if (!hasRecentStepUp) {
        throw new ForbiddenException('iam.mfa_re_enroll_requires_step_up');
      }
    }

    const res = await this.auth.enrollTotp(p.userId, {
      sessionId: p.sessionId,
      allowRotation: alreadyEnabled,
    });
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
    const ok = await this.auth.verifyMfa(p.userId, p.sessionId, body.code, {
      sessionHasMfa: p.hasMfa,
      sessionStepUpAt: p.stepUpVerifiedAt,
    });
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
    if (!ok) {
      if (body.totpCode !== undefined) throw new UnprocessableEntityException('iam.totp_invalid');
      throw new UnauthorizedException('iam.step_up_invalid');
    }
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

  /** FS-IAM-02 / AC-004: suspends in-scope memberships inside this tenant and revokes tenant sessions if none remain active. */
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
    const targetScope = this.tenant.authorizedTargetScope();
    if (!targetScope || (!targetScope.tenantWide && targetScope.allowedSchoolIds.length === 0)) {
      throw new ForbiddenException('authz.denied');
    }

    const remainingActiveInTenant = await this.tenant.transaction(async (tx, scope) => {
      const activeAdmins = (
        await tx.execute<{ id: string; user_id: string; role: string }>(sql`
          select id, user_id, role
          from core_tenancy.memberships
          where status = 'active'
            and role in (${sql.join(
              ADMIN_ROLE_NAMES.map((name) => sql`${name}`),
              sql`, `,
            )})
          order by id asc
          for update
        `)
      ).rows.filter((a) => isGroupAdmin(a.role) || isSchoolAdmin(a.role));

      const targetMemberships = targetScope.tenantWide
        ? (
            await tx.execute<{ id: string; role: string }>(
              sql`select id, role from core_tenancy.memberships where user_id = ${targetUserId} and status = 'active'`,
            )
          ).rows
        : (
            await tx.execute<{ id: string; role: string }>(
              sql`select id, role from core_tenancy.memberships
                  where user_id = ${targetUserId}
                    and status = 'active'
                    and school_id in (${sql.join(
                      targetScope.allowedSchoolIds.map((id) => sql`${id}::uuid`),
                      sql`, `,
                    )})`,
            )
          ).rows;

      if (targetMemberships.length === 0) throw new NotFoundException('resource.not_found');

      const suspendedIds = new Set(targetMemberships.map((m) => m.id));
      const touchesSchoolAdmin = targetMemberships.some((m) => isSchoolAdmin(m.role));
      if (touchesSchoolAdmin) {
        const remainingSchoolAdmins = new Set(
          activeAdmins.filter((a) => !suspendedIds.has(a.id) && isSchoolAdmin(a.role)).map((a) => a.user_id),
        );
        if (remainingSchoolAdmins.size === 0) {
          throw new UnprocessableEntityException('iam.last_admin_lockout');
        }
      }
      const touchesGroupAdmin = targetMemberships.some((m) => isGroupAdmin(m.role));
      if (touchesGroupAdmin) {
        const remainingAnyAdmins = new Set(activeAdmins.filter((a) => !suspendedIds.has(a.id)).map((a) => a.user_id));
        if (remainingAnyAdmins.size === 0) {
          throw new UnprocessableEntityException('iam.last_admin_lockout');
        }
      }

      const idSql = sql.join(
        targetMemberships.map((m) => sql`${m.id}::uuid`),
        sql`, `,
      );
      await tx.execute(sql`
        update core_tenancy.memberships
        set status = 'suspended', suspended_at = now(), suspended_reason = ${body.reason}, updated_at = now()
        where id in (${idSql}) and status = 'active'
      `);

      const remRow = (
        await tx.execute<{ c: string }>(
          sql`select count(*)::text as c from core_tenancy.memberships where user_id = ${targetUserId} and status = 'active'`,
        )
      ).rows[0];

      const auditData = JSON.stringify({
        reason: body.reason,
        membershipIds: targetMemberships.map((m) => m.id),
      });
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

      return Number(remRow?.c ?? 0);
    });

    if (remainingActiveInTenant === 0) {
      await this.auth.revokeUserTenantSessions(targetUserId as UserId, p.tenantId, body.reason);
    }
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
    const targetScope = this.tenant.authorizedTargetScope();
    if (!targetScope || (!targetScope.tenantWide && targetScope.allowedSchoolIds.length === 0)) {
      throw new ForbiddenException('authz.denied');
    }

    await this.tenant.transaction(async (tx) => {
      const updated = targetScope.tenantWide
        ? (
            await tx.execute<{ id: string }>(sql`
              update core_tenancy.memberships
              set assurance_level = ${body.assuranceLevel}, updated_at = now()
              where user_id = ${targetUserId} and status = 'active'
              returning id
            `)
          ).rows
        : (
            await tx.execute<{ id: string }>(sql`
              update core_tenancy.memberships
              set assurance_level = ${body.assuranceLevel}, updated_at = now()
              where user_id = ${targetUserId}
                and status = 'active'
                and school_id in (${sql.join(
                  targetScope.allowedSchoolIds.map((id) => sql`${id}::uuid`),
                  sql`, `,
                )})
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
