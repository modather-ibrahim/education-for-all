import { Body, Controller, Inject, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { explain, getRoleTemplate, resolveTemplateId, simulateWhatIf, type RoleAssignment, type ScopeCode } from '@pc/authz';
import { sql } from '@pc/db';
import { newId } from '@pc/ports';
import { RequirePermission } from '../auth/authz.decorator.js';
import { AuthzGuard } from '../auth/authz.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import {
  AuthzExplainRequestDto,
  AuthzExplainResponseDto,
  AuthzSimulateRequestDto,
  AuthzSimulateResponseDto,
} from '../dto.js';
import { TenantContext } from '../infra/tenant-context.js';

@ApiTags('authz')
@ApiCookieAuth()
@UseGuards(SessionGuard, AuthzGuard)
@Controller({ path: 'authz', version: '1' })
export class AuthzController {
  constructor(@Inject(TenantContext) private readonly tenant: TenantContext) {}

  /** FS-AZ-03 ("Why?"): single-engine explanation with Vault redaction & audit for other users. */
  @Post('explain')
  @RequirePermission('authz.explain.view')
  @ZodResponse({ status: 200, type: AuthzExplainResponseDto })
  async explainDecision(@Body() body: AuthzExplainRequestDto) {
    const principal = this.tenant.principal();
    const now = new Date();
    const campusId = body.campusId ?? principal.tenantId;
    const roleAssignments: RoleAssignment[] = [];
    for (const raw of body.targetRoleTemplates) {
      const templateId = resolveTemplateId(raw);
      if (!templateId) continue;
      const tpl = getRoleTemplate(templateId);
      if (!tpl) continue;
      roleAssignments.push({
        id: `explain-${templateId}`,
        roleId: raw,
        templateId,
        scope: tpl.defaultScope,
        scopeTargetId: tpl.defaultScope === 'T' ? principal.tenantId : campusId,
      });
    }

    const result = explain(
      {
        subject: {
          userId: body.targetUserId,
          tenantId: principal.tenantId,
          hasMfa: true,
          stepUpVerifiedAt: now,
          roleAssignments,
          relationships: [],
        },
        resource: {
          type: body.resourceType,
          id: body.resourceId,
          tenantId: principal.tenantId,
          scope: { tenantId: principal.tenantId, campusId },
        },
        action: body.action,
        context: {
          tenantId: principal.tenantId,
          now,
          channel: 'web',
          purpose: body.purpose,
        },
      },
      true,
    );

    if (body.targetUserId !== principal.userId) {
      await this.tenant.transaction(async (tx) => {
        await tx.execute(sql`insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
          values ((select app.require_tenant()), ${newId()}, ${principal.userId}, 'authz.explain.viewed', ${body.targetUserId},
                  ${JSON.stringify({ targetAction: body.action, allowed: result.decision.allowed })}::jsonb)`);
      });
    }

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
