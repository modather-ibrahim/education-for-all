import { type CanActivate, type ExecutionContext, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { evaluate, getRoleTemplate, resolveTemplateId, type RoleAssignment } from '@pc/authz';
import type { FastifyRequest } from 'fastify';
import { TenantContext } from '../infra/tenant-context.js';
import { AUTHZ_POLICY_KEY, type RouteAuthzPolicy } from './authz.decorator.js';

@Injectable()
export class AuthzGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(TenantContext) private readonly tenant: TenantContext,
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
    const campusId = params['campusId'] ?? principal.tenantId;
    const now = new Date();

    const roleAssignments: RoleAssignment[] = [];
    for (const rawRole of principal.roles) {
      const templateId = resolveTemplateId(rawRole);
      if (!templateId) continue;
      const tpl = getRoleTemplate(templateId);
      if (!tpl) continue;
      roleAssignments.push({
        id: `session-${templateId}`,
        roleId: rawRole,
        templateId,
        scope: tpl.defaultScope,
        scopeTargetId: tpl.defaultScope === 'T' ? principal.tenantId : campusId,
      });
    }

    const decision = evaluate({
      subject: {
        userId: principal.userId,
        tenantId: principal.tenantId,
        // MFA/step-up enforcement on live sessions lands in MS-01 IAM slice; session-level default here.
        hasMfa: true,
        stepUpVerifiedAt: now,
        roleAssignments,
        relationships: [],
      },
      resource: {
        type: policy.permission.split('.').slice(0, 2).join('.'),
        id: params['id'],
        tenantId: principal.tenantId,
        scope: {
          tenantId: principal.tenantId,
          campusId,
        },
        state: 'draft',
      },
      action: policy.permission,
      context: {
        tenantId: principal.tenantId,
        now,
        channel: 'api',
      },
    });

    if (!decision.allowed) throw new ForbiddenException('authz.denied');
    return true;
  }
}
