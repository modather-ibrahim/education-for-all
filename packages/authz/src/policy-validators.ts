import { getPermission, isKnownPermission } from './catalog.js';
import { getRoleTemplate } from './templates.js';
import type {
  PolicyValidationResult,
  ValidateCustomRoleInput,
  ValidateExplicitDenyInput,
} from './types.js';

export function validateExplicitDeny(input: ValidateExplicitDenyInput): PolicyValidationResult {
  const violations: string[] = [];
  const actorSet = new Set(input.actorPermissions);

  if (!actorSet.has('authz.deny.create')) {
    violations.push('missing_permission:authz.deny.create');
  }
  if (input.actorId === input.targetUserId) {
    violations.push('esc2_self_deny_forbidden');
  }
  if (input.targetIsLastAdmin) {
    violations.push('di11_cannot_lock_last_admin');
  }
  if (input.deny.patternType === 'permission' && input.deny.permission) {
    if (!isKnownPermission(input.deny.permission)) {
      violations.push(`unknown_permission:${input.deny.permission}`);
    } else if (!actorSet.has(input.deny.permission)) {
      violations.push(`esc1_actor_lacks_target_permission:${input.deny.permission}`);
    }
  }
  if (!input.deny.reasonCode.trim()) {
    violations.push('missing_reason_code');
  }
  return {
    valid: violations.length === 0,
    violations,
    requiresSecondApproval: false,
  };
}

export function validateCustomRole(input: ValidateCustomRoleInput): PolicyValidationResult {
  const violations: string[] = [];
  const actorSet = new Set(input.actorPermissions);
  const permSet = new Set(input.permissions);
  const tpl = input.baseTemplateId ? getRoleTemplate(input.baseTemplateId) : undefined;
  let requiresSecondApproval = false;

  for (const permId of input.permissions) {
    if (!isKnownPermission(permId)) {
      violations.push(`unknown_permission:${permId}`);
      continue;
    }
    const perm = getPermission(permId)!;
    if (perm.sensitivity !== 'standard') requiresSecondApproval = true;
    if (!actorSet.has(permId)) {
      violations.push(`esc1_actor_lacks_permission:${permId}`);
    }
    for (const dep of perm.dependsOn) {
      if (!permSet.has(dep)) {
        violations.push(`pa02_missing_dependency:${permId}->${dep}`);
      }
    }
    if (tpl) {
      const ng = tpl.neverGrants;
      if (ng.noVault && perm.isVault) {
        violations.push(`never_grants_vault:${permId}`);
        requiresSecondApproval = true;
      }
      if (ng.forbiddenPermissions?.includes(permId)) violations.push(`never_grants_perm:${permId}`);
      if (ng.forbiddenModules?.includes(perm.module)) violations.push(`never_grants_module:${permId}`);
      if (ng.forbiddenActions?.includes(perm.action)) violations.push(`never_grants_action:${permId}`);
    }
  }

  return {
    valid: violations.length === 0,
    violations,
    requiresSecondApproval,
  };
}
