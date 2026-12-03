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

    const baseAssignments = buildRoleAssignments(principal);
    const hasActiveRt13 = baseAssignments.some((ra) => ra.templateId === 'RT-13');

    if (policy.options?.allowCrossBranchSafeguarding && !hasActiveRt13) {
      throw new ForbiddenException('authz.denied');
    }

    // F1: Cross-branch safeguarding override for active RT-13 leads (enforces MFA + Step-Up + written reason + audit).
    const roleAssignments: RoleAssignment[] = policy.options?.allowCrossBranchSafeguarding
      ? [
          ...baseAssignments,
          {
            id: 'f1-cross-branch-safeguarding',
            roleId: 'RT-13',
            templateId: 'RT-13',
            customPermissions: ['tenancy.identity_document.view_full'],
            scope: 'T',
            scopeTargetId: principal.tenantId,
          },
        ]
      : baseAssignments;

    const assignedSchool = principal.memberships.find((m) => typeof m.schoolId === 'string' && m.schoolId.length > 0)?.schoolId;
    const targetUserId =
      (policy.options?.targetUserParam ? params[policy.options.targetUserParam] : undefined) ??
      (typeof body['targetUserId'] === 'string' ? body['targetUserId'] : undefined);
    const purpose =
      policy.options?.purposeBodyField && typeof body[policy.options.purposeBodyField] === 'string'
        ? (body[policy.options.purposeBodyField] as string)
        : undefined;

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
          assuranceLevel: principal.assuranceLevel,
          roleAssignments,
          relationships: [],
          supportGrant: principal.supportGrant,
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
          purpose,
          targetUserId,
          requestedSelfAction: Boolean(targetUserId && targetUserId === principal.userId),
          mfaRequiredForSensitiveRoles: this.config.profile !== 'lan',
          mfaRequiredRoleCategories: principal.mfaRequiredRoleCategories,
        },
      });

    if (policy.options?.resourceLoader) {
      const resourceId = params[policy.options.resourceIdParam ?? policy.options.scopeParam ?? 'id'];
      const loaded = resourceId ? await this.resourceLoader.load(policy.options.resourceLoader, resourceId) : { exists: false };

      const isCapablePrecheck = () => {
        // R3 F1 fix: evaluate capability across ALL active assignment scopes deterministically (never only first membership).
        const candidateCampuses = new Set<string>(
          roleAssignments.map((ra) => ra.scopeTargetId).filter((id) => id !== '__UNASSIGNED_SCHOOL__'),
        );
        if (assignedSchool) candidateCampuses.add(assignedSchool);
        if (candidateCampuses.size === 0) candidateCampuses.add('__NO_CAMPUS__');

        return [...candidateCampuses].some(
          (campusId) =>
            evaluateWith({
              campusId,
              state: 'published',
              creatorId: '__CAPABILITY_PRECHECK__',
            }).allowed,
        );
      };

      if (!loaded.exists) {
        if (isCapablePrecheck()) throw new NotFoundException('resource.not_found');
        throw new ForbiddenException('authz.denied');
      }

      if (loaded.campusIds && loaded.campusIds.length > 0) {
        const decisions = loaded.campusIds.map((cId) => ({
          campusId: cId,
          decision: evaluateWith({
            resourceId: loaded.id,
            campusId: cId,
            state: loaded.state ?? policy.options?.resourceState,
            creatorId: loaded.creatorId,
            ownerId: loaded.ownerId,
          }),
        }));
        const allowedSchoolIds = decisions
          .filter((d) => d.decision.allowed && d.campusId !== '__UNSCOPED_RESOURCE__')
          .map((d) => d.campusId);
        const anyAllowed = decisions.some((d) => d.decision.allowed);
        const tenantWide = evaluateWith({
          resourceId: loaded.id,
          campusId: '__TENANT_WIDE_PROBE__',
          state: loaded.state ?? policy.options?.resourceState,
          creatorId: loaded.creatorId,
          ownerId: loaded.ownerId,
        }).allowed;

        if (!anyAllowed && !tenantWide) {
          if (!isCapablePrecheck()) throw new ForbiddenException('authz.denied');
          if (decisions.every((d) => d.decision.httpStatusHint === 404)) {
            throw new NotFoundException('resource.not_found');
          }
          throw new ForbiddenException('authz.denied');
        }

        this.tenant.setAuthorizedTargetScope({ tenantWide, allowedSchoolIds });
        return true;
      }

      const decision = evaluateWith({
        resourceId: loaded.id,
        campusId:
          loaded.campusId ??
          (policy.options.resourceLoader === 'support_grant' ? (assignedSchool ?? '__NO_CAMPUS__') : '__UNSCOPED_RESOURCE__'),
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
