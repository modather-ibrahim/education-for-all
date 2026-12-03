import { Body, Controller, Inject, NotFoundException, Post } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { explain, getRoleTemplate, resolveTemplateId, simulateWhatIf, type RoleAssignment, type ScopeCode } from '@pc/authz';
import { sql } from '@pc/db';
import { newId } from '@pc/ports';
import { RequirePermission } from '../auth/authz.decorator.js';
import type { ApiConfig } from '../config.js';
import {
  AuthzExplainRequestDto,
  AuthzExplainResponseDto,
  AuthzSimulateRequestDto,
  AuthzSimulateResponseDto,
} from '../dto.js';
import { TenantContext } from '../infra/tenant-context.js';
import { CONFIG } from '../tokens.js';

@ApiTags('authz')
@ApiCookieAuth()
@Controller({ path: 'authz', version: '1' })
export class AuthzController {
  constructor(
    @Inject(TenantContext) private readonly tenant: TenantContext,
    @Inject(CONFIG) private readonly config: ApiConfig,
  ) {}

  /** FS-AZ-03 ("Why?"): single-engine explanation over REAL DB memberships under RLS (`H2`). */
  @Post('explain')
  @RequirePermission('authz.explain.view')
  @ZodResponse({ status: 200, type: AuthzExplainResponseDto })
  async explainDecision(@Body() body: AuthzExplainRequestDto) {
    const principal = this.tenant.principal();
    const now = new Date();

    const result = await this.tenant.transaction(async (tx) => {
      const rows = (
        await tx.execute<{ id: string; role: string; school_id: string | null }>(
          sql`select id, role, school_id from core_tenancy.memberships where user_id = ${body.targetUserId}`,
        )
      ).rows;
      if (rows.length === 0) throw new NotFoundException('resource.not_found');

      const roleAssignments: RoleAssignment[] = [];
      for (const row of rows) {
        const templateId = resolveTemplateId(row.role);
        if (!templateId) continue;
        const tpl = getRoleTemplate(templateId);
        if (!tpl) continue;
        roleAssignments.push({
          id: row.id,
          roleId: row.role,
          templateId,
          scope: tpl.defaultScope,
          scopeTargetId: tpl.defaultScope === 'T' ? principal.tenantId : (row.school_id ?? '__UNASSIGNED_SCHOOL__'),
        });
      }

      const assignedCampus = rows.find((r) => typeof r.school_id === 'string' && r.school_id.length > 0)?.school_id;
      const targetCampusId = body.campusId ?? assignedCampus ?? '__NO_CAMPUS__';

      const isSelf = body.targetUserId === principal.userId;
      const explained = explain(
        {
          subject: {
            userId: body.targetUserId,
            tenantId: principal.tenantId,
            hasMfa: isSelf ? principal.hasMfa : false,
            stepUpVerifiedAt: isSelf ? principal.stepUpVerifiedAt : undefined,
            roleAssignments,
            relationships: [],
          },
          resource: {
            type: body.resourceType,
            id: body.resourceId,
            tenantId: principal.tenantId,
            scope: { tenantId: principal.tenantId, campusId: targetCampusId },
          },
          action: body.action,
          context: {
            tenantId: principal.tenantId,
            now,
            enabledModules: principal.enabledModules,
            entitlements: principal.entitlements,
            killSwitches: principal.killSwitches,
            channel: 'web',
            purpose: body.purpose,
            mfaRequiredForSensitiveRoles: this.config.profile !== 'lan',
            mfaRequiredRoleCategories: principal.mfaRequiredRoleCategories,
          },
        },
        true,
      );

      if (body.targetUserId !== principal.userId) {
        await tx.execute(sql`insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
          values ((select app.require_tenant()), ${newId()}, ${principal.userId}, 'authz.explain.viewed', ${body.targetUserId},
                  ${JSON.stringify({ targetAction: body.action, allowed: explained.decision.allowed })}::jsonb)`);
      }
      return explained;
    });

    return {
      allowed: result.decision.allowed,
      httpStatusHint: result.decision.httpStatusHint,
      primaryReasonCode: result.decision.primaryReasonCode,
      vaultRedacted: result.vaultRedacted,
      adminSummary: { ar: result.adminSummary.ar, en: result.adminSummary.en },
      userMessage: { ar: result.userMessage.ar, en: result.userMessage.en },
      steps: result.decision.steps.map((s) => ({ ...s })),
    };
  }

  /** FS-AZ-04 ("What-If?"): simulates impact of role changes before saving. */
  @Post('simulate')
  @RequirePermission('authz.simulate.view')
  @ZodResponse({ status: 200, type: AuthzSimulateResponseDto })
  simulate(@Body() body: AuthzSimulateRequestDto) {
    const principal = this.tenant.principal();
    const actorPermissions: string[] = [];
    for (const raw of principal.roles) {
      const tid = resolveTemplateId(raw);
      const tpl = tid ? getRoleTemplate(tid) : undefined;
      if (tpl) {
        for (const gr of tpl.grants) actorPermissions.push(gr.permission);
      }
    }
    const baseTemplateId = body.baseTemplateId ? resolveTemplateId(body.baseTemplateId) : undefined;
    const sim = simulateWhatIf({
      tenantId: principal.tenantId,
      actorId: principal.userId,
      actorPermissions,
      baseTemplateId,
      proposedRoleName: body.proposedRoleName,
      currentPermissions: body.currentPermissions,
      proposedPermissions: body.proposedPermissions,
      scope: body.scope as ScopeCode,
      affectedUsers: body.affectedUserIds.map((userId) => ({
        userId,
        currentAssignments: [
          {
            id: `sim-${userId}`,
            roleId: body.proposedRoleName,
            scope: body.scope as ScopeCode,
            scopeTargetId: principal.tenantId,
          },
        ],
      })),
    });
    return {
      affectedUserCount: sim.affectedUserCount,
      gained: [...sim.gained],
      lost: [...sim.lost],
      guaranteeViolations: [...sim.guaranteeViolations],
      dependencyViolations: [...sim.dependencyViolations],
      escalationViolations: [...sim.escalationViolations],
      requiresApproval: sim.requiresApproval,
      summary: { ar: sim.summary.ar, en: sim.summary.en },
    };
  }
}
