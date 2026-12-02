export * from './types.js';

import type {
  AuthzDecision,
  AuthzRequest,
  ExplainResult,
  PermissionDefinition,
  PermissionId,
  PolicyValidationResult,
  RoleTemplateDefinition,
  RoleTemplateId,
  ValidateCustomRoleInput,
  ValidateExplicitDenyInput,
  WhatIfInput,
  WhatIfResult,
} from './types.js';

export const RESOURCES: readonly string[] = [];
export const PERMISSIONS: readonly PermissionDefinition[] = [];
export const ROLE_TEMPLATES: readonly RoleTemplateDefinition[] = [];

export function isKnownPermission(_id: string): _id is PermissionId {
  throw new Error('NOT_IMPLEMENTED');
}

export function getPermission(_id: string): PermissionDefinition | undefined {
  throw new Error('NOT_IMPLEMENTED');
}

export function getRoleTemplate(_id: RoleTemplateId): RoleTemplateDefinition | undefined {
  throw new Error('NOT_IMPLEMENTED');
}

export function resolveTemplateId(_roleOrTemplate: string): RoleTemplateId | undefined {
  throw new Error('NOT_IMPLEMENTED');
}

export function evaluate(_req: AuthzRequest, _options?: { readonly trace?: boolean }): AuthzDecision {
  throw new Error('NOT_IMPLEMENTED');
}

export function explain(_req: AuthzRequest, _viewerIsAdmin = true): ExplainResult {
  throw new Error('NOT_IMPLEMENTED');
}

export function simulateWhatIf(_input: WhatIfInput): WhatIfResult {
  throw new Error('NOT_IMPLEMENTED');
}

export function validateExplicitDeny(_input: ValidateExplicitDenyInput): PolicyValidationResult {
  throw new Error('NOT_IMPLEMENTED');
}

export function validateCustomRole(_input: ValidateCustomRoleInput): PolicyValidationResult {
  throw new Error('NOT_IMPLEMENTED');
}
