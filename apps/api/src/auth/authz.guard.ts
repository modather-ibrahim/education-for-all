import { type CanActivate, type ExecutionContext, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { evaluate, getRoleTemplate, resolveTemplateId, type RoleAssignment } from '@pc/authz';
import type { FastifyRequest } from 'fastify';
import type { ApiConfig } from '../config.js';
import { TenantContext, type Principal } from '../infra/tenant-context.js';
import { CONFIG } from '../tokens.js';
import { AUTHZ_POLICY_KEY, type RouteAuthzPolicy } from './authz.decorator.js';
import { ResourcePolicyLoader, type LoadedResourceState } from './resource-policy.loader.js';

@Injectable()
export class AuthzGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(TenantContext) private readonly tenant: TenantContext,
    @Inject(CONFIG) private readonly config: ApiConfig,
    @Inject(ResourcePolicyLoader) private readonly resourceLoader: ResourcePolicyLoader,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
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

    const roleAssignments = buildRoleAssignments(principal);
    const assignedSchool = principal.memberships.find((m) => typeof m.schoolId === 'string' && m.schoolId.length > 0)?.schoolId;
    const targetUserId =
      (policy.options?.targetUserParam ? params[policy.options.targetUserParam] : undefined) ??
      (typeof body['targetUserId'] === 'string' ? body['targetUserId'] : undefined);

    const evaluateWith = (args: {
      readonly resourceId?: string;
      readonly campusId: string;
      readonly state?: LoadedResourceState;
      readonly creatorId?: string;
      readonly ownerId?: string;
    }) =>
      evaluate({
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
          id: args.resourceId,
          tenantId: principal.tenantId,
          scope: {
            tenantId: principal.tenantId,
            campusId: args.campusId,
          },
          state: args.state,
          creatorId: args.creatorId,
          ownerId: args.ownerId,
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
          mfaRequiredRoleCategories: principal.mfaRequiredRoleCategories,
        },
      });

    if (policy.options?.resourceLoader) {
      const resourceId = params[policy.options.resourceIdParam ?? policy.options.scopeParam ?? 'id'];
      const loaded = resourceId ? await this.resourceLoader.load(policy.options.resourceLoader, resourceId) : { exists: false };

      if (!loaded.exists) {
        const capabilityCheck = evaluateWith({
          campusId: assignedSchool ?? '__NO_CAMPUS__',
          state: 'published',
          creatorId: '__CAPABILITY_PRECHECK__',
        });
        if (capabilityCheck.allowed) throw new NotFoundException('resource.not_found');
        throw new ForbiddenException('authz.denied');
      }

      const decision = evaluateWith({
        resourceId: loaded.id,
        campusId: loaded.campusId ?? '__UNSCOPED_RESOURCE__',
        state: loaded.state ?? policy.options.resourceState,
        creatorId: loaded.creatorId,
        ownerId: loaded.ownerId,
      });
      if (!decision.allowed) {
        if (decision.httpStatusHint === 404) throw new NotFoundException('resource.not_found');
        throw new ForbiddenException('authz.denied');
      }
      return true;
    }

    const scopeParamName = policy.options?.scopeParam;
    const requestedCampus =
      (scopeParamName ? params[scopeParamName] : undefined) ??
      params['campusId'] ??
      params['schoolId'] ??
      (typeof body['campusId'] === 'string' ? body['campusId'] : undefined) ??
      (typeof body['schoolId'] === 'string' ? body['schoolId'] : undefined);

    if (scopeParamName && requestedCampus && !principal.tenantSchoolIds.includes(requestedCampus)) {
      throw new NotFoundException('resource.not_found');
    }

    const decision = evaluateWith({
      resourceId: params['id'] ?? (scopeParamName ? requestedCampus : undefined),
      campusId: requestedCampus ?? assignedSchool ?? '__NO_CAMPUS__',
      state: policy.options?.resourceState,
    });
    if (!decision.allowed) {
      if (decision.httpStatusHint === 404) throw new NotFoundException('resource.not_found');
      throw new ForbiddenException('authz.denied');
    }
    return true;
  }
}

function buildRoleAssignments(principal: Principal): RoleAssignment[] {
  const assignments: RoleAssignment[] = [];
  for (const m of principal.memberships) {
    const templateId = resolveTemplateId(m.role);
    if (!templateId) continue;
    const tpl = getRoleTemplate(templateId);
    if (!tpl) continue;
    const scopeTargetId = tpl.defaultScope === 'T' ? principal.tenantId : (m.schoolId ?? '__UNASSIGNED_SCHOOL__');
    assignments.push({
      id: m.id,
      roleId: m.role,
      templateId,
      scope: tpl.defaultScope,
      scopeTargetId,
    });
  }
  return assignments;
}
