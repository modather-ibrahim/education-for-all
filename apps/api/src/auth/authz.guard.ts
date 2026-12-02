import { type CanActivate, type ExecutionContext, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { evaluate, getRoleTemplate, resolveTemplateId, type RoleAssignment } from '@pc/authz';
import type { FastifyRequest } from 'fastify';
import type { ApiConfig } from '../config.js';
import { TenantContext } from '../infra/tenant-context.js';
import { CONFIG } from '../tokens.js';
import { AUTHZ_POLICY_KEY, type RouteAuthzPolicy } from './authz.decorator.js';

@Injectable()
export class AuthzGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(TenantContext) private readonly tenant: TenantContext,
    @Inject(CONFIG) private readonly config: ApiConfig,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const policy = this.reflector.getAllAndOverride<RouteAuthzPolicy | undefined>(AUTHZ_POLICY_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!policy) throw new ForbiddenException('authz.missing_policy');
    if (policy.mode === 'public') return true;

    const principal = this.tenant.principal();
    if (policy.mode === 'self') return true;

    const req = context.switchToHttp().getRequest<FastifyRequest>();
    const params = (req.params ?? {}) as Record<string, string | undefined>;
    const body = (req.body ?? {}) as Record<string, unknown>;

    const scopeParamName = policy.options?.scopeParam;
    const requestedCampus =
      (scopeParamName ? params[scopeParamName] : undefined) ??
      params['campusId'] ??
      params['schoolId'] ??
      (typeof body['campusId'] === 'string' ? body['campusId'] : undefined) ??
      (typeof body['schoolId'] === 'string' ? body['schoolId'] : undefined);

    const assignedSchool = principal.memberships.find((m) => typeof m.schoolId === 'string' && m.schoolId.length > 0)?.schoolId;
    if (scopeParamName && requestedCampus && !principal.tenantSchoolIds.includes(requestedCampus)) {
      throw new NotFoundException('resource.not_found');
    }
    const targetCampusId = requestedCampus ?? assignedSchool ?? '__NO_CAMPUS__';

    const roleAssignments: RoleAssignment[] = [];
    for (const m of principal.memberships) {
      const templateId = resolveTemplateId(m.role);
      if (!templateId) continue;
      const tpl = getRoleTemplate(templateId);
      if (!tpl) continue;
      const scopeTargetId = tpl.defaultScope === 'T' ? principal.tenantId : (m.schoolId ?? '__UNASSIGNED_SCHOOL__');
      roleAssignments.push({
        id: m.id,
        roleId: m.role,
        templateId,
        scope: tpl.defaultScope,
        scopeTargetId,
      });
    }

    const targetUserId =
      (policy.options?.targetUserParam ? params[policy.options.targetUserParam] : undefined) ??
      (typeof body['targetUserId'] === 'string' ? body['targetUserId'] : undefined);

    const decision = evaluate({
      subject: {
        userId: principal.userId,
        tenantId: principal.tenantId,
        hasMfa: principal.hasMfa,
        stepUpVerifiedAt: principal.stepUpVerifiedAt,
        roleAssignments,
        relationships: [],
      },
      resource: {
        type: policy.permission.split('.').slice(0, 2).join('.'),
        id: params['id'],
        tenantId: principal.tenantId,
        scope: {
          tenantId: principal.tenantId,
          campusId: targetCampusId,
        },
        state: policy.options?.resourceState ?? (req.method === 'GET' ? 'published' : 'draft'),
        creatorId: typeof body['creatorId'] === 'string' ? body['creatorId'] : undefined,
      },
      action: policy.permission,
      context: {
        tenantId: principal.tenantId,
        now: new Date(),
        enabledModules: principal.enabledModules,
        entitlements: principal.entitlements,
        killSwitches: principal.killSwitches,
        channel: 'api',
        targetUserId,
        requestedSelfAction: Boolean(targetUserId && targetUserId === principal.userId),
        mfaRequiredForSensitiveRoles: this.config.profile !== 'lan',
      },
    });

    if (!decision.allowed) throw new ForbiddenException('authz.denied');
    return true;
  }
}
