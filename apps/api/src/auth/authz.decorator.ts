import { SetMetadata } from '@nestjs/common';
import type { PermissionId } from '@pc/authz';

export const AUTHZ_POLICY_KEY = 'pc:authz_policy';

export type ResourceLoaderKind = 'document' | 'school' | 'identity_document' | 'support_grant' | 'user';

export interface RoutePolicyOptions {
  readonly scopeParam?: string;
  readonly targetUserParam?: string;
  readonly resourceState?: 'draft' | 'published' | 'approved' | 'closed';
  readonly resourceLoader?: ResourceLoaderKind;
  readonly resourceIdParam?: string;
  readonly allowCrossBranchSafeguarding?: boolean;
  readonly purposeBodyField?: string;
}

export type RouteAuthzPolicy =
  | { readonly mode: 'public' }
  | { readonly mode: 'self' }
  | { readonly mode: 'permission'; readonly permission: PermissionId; readonly options?: RoutePolicyOptions };

/** Marks a route as intentionally unauthenticated (e.g. liveness probe). */
export const PublicRoute = () => SetMetadata(AUTHZ_POLICY_KEY, { mode: 'public' } satisfies RouteAuthzPolicy);

/** Marks a route as accessible to any authenticated tenant member for self-inspection. */
export const AuthenticatedSelfRoute = () => SetMetadata(AUTHZ_POLICY_KEY, { mode: 'self' } satisfies RouteAuthzPolicy);

/** Enforces a closed-catalog permission from @pc/authz on the route (T100 RBAC-01). */
export const RequirePermission = (permission: PermissionId, options?: RoutePolicyOptions) =>
  SetMetadata(AUTHZ_POLICY_KEY, { mode: 'permission', permission, ...(options ? { options } : {}) } satisfies RouteAuthzPolicy);
