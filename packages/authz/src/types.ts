export type HierarchicalScope = 'T' | 'C' | 'P' | 'L' | 'D' | 'S';
export type RelationshipScope = 'K' | 'Q' | 'M' | 'N' | 'G' | 'A' | 'O';
export type ScopeCode = HierarchicalScope | RelationshipScope | 'PLATFORM';

export const HIERARCHICAL_SCOPES: readonly HierarchicalScope[] = ['T', 'C', 'P', 'L', 'D', 'S'] as const;

export type LiveRelationshipKind =
  | 'guardian_of'
  | 'teaches'
  | 'substitutes'
  | 'homeroom_of'
  | 'heads'
  | 'counsels'
  | 'case_team'
  | 'cares_for'
  | 'pays_for'
  | 'applicant_guardian_of';

export type GuardianRight = 'academic_view' | 'financial' | 'pickup' | 'health_consent';
export type GuardianAssuranceLevel = 0 | 1 | 2 | 3;
export type SensitivityLevel = 'standard' | 'sensitive' | 'vault';
export type SodRule = 'SOD-1' | 'SOD-2' | 'SOD-3' | 'SOD-4' | 'SOD-5';
export type FieldRestrictionId =
  | 'FR-01'
  | 'FR-02'
  | 'FR-03'
  | 'FR-04'
  | 'FR-05'
  | 'FR-06'
  | 'FR-07'
  | 'FR-08'
  | 'FR-09'
  | 'FR-10'
  | 'FR-11'
  | 'FR-12';

export type RoleTemplateId =
  | 'RT-P1'
  | 'RT-P2'
  | 'RT-01'
  | 'RT-02'
  | 'RT-03'
  | 'RT-04'
  | 'RT-05'
  | 'RT-06'
  | 'RT-07'
  | 'RT-08'
  | 'RT-09'
  | 'RT-10'
  | 'RT-11'
  | 'RT-12'
  | 'RT-13'
  | 'RT-14'
  | 'RT-15'
  | 'RT-16'
  | 'RT-17'
  | 'RT-18'
  | 'RT-19'
  | 'RT-20'
  | 'RT-21'
  | 'RT-22'
  | 'RT-23'
  | 'RT-30'
  | 'RT-31'
  | 'RT-32'
  | 'RT-33'
  | 'RT-O1';

export type PermissionId = string;

export interface PermissionDefinition {
  readonly id: PermissionId;
  readonly module: string;
  readonly resource: string;
  readonly action: string;
  readonly allowedScopes: readonly ScopeCode[];
  readonly sensitivity: SensitivityLevel;
  readonly requiresStepUp: boolean;
  readonly sodRules: readonly SodRule[];
  readonly dependsOn: readonly PermissionId[];
  readonly isWrite: boolean;
  readonly isVault: boolean;
  readonly labelAr: string;
  readonly labelEn: string;
}

export interface RoleTemplateGrant {
  readonly permission: PermissionId;
  readonly scope: ScopeCode;
  readonly conditionNote?: string;
}

export interface RoleTemplateNeverGrants {
  readonly noVault?: boolean;
  readonly noTenantData?: boolean;
  readonly forbiddenPermissions?: readonly PermissionId[];
  readonly forbiddenModules?: readonly string[];
  readonly forbiddenActions?: readonly string[];
}

export interface RoleTemplateDefinition {
  readonly id: RoleTemplateId;
  readonly nameAr: string;
  readonly nameEn: string;
  readonly defaultScope: ScopeCode;
  readonly requiresMfa: 'required' | 'optional' | 'conditional' | 'none';
  readonly isRestrictiveLayer?: boolean;
  readonly grants: readonly RoleTemplateGrant[];
  readonly neverGrants: RoleTemplateNeverGrants;
}

export interface ScopeNode {
  readonly tenantId: string;
  readonly campusId?: string;
  readonly phaseId?: string;
  readonly levelId?: string;
  readonly departmentId?: string;
  readonly sectionId?: string;
  readonly courseId?: string;
  readonly sessionId?: string;
  readonly studentId?: string;
  readonly caseId?: string;
  readonly accountId?: string;
  readonly applicantId?: string;
}

export interface RoleAssignment {
  readonly id: string;
  readonly roleId: string;
  readonly templateId?: RoleTemplateId;
  readonly customPermissions?: readonly PermissionId[];
  readonly scope: ScopeCode;
  readonly scopeTargetId: string;
  readonly validFrom?: Date;
  readonly validUntil?: Date;
  readonly suspended?: boolean;
}

export interface RelationshipTuple {
  readonly kind: LiveRelationshipKind;
  readonly subjectId: string;
  readonly targetId: string;
  readonly tenantId: string;
  readonly validFrom?: Date;
  readonly validUntil?: Date;
  readonly revoked?: boolean;
  readonly rights?: readonly GuardianRight[];
  readonly custodyRestricted?: boolean;
  readonly studentAge?: number;
  readonly majorityAge?: number;
}

export interface ExplicitDeny {
  readonly id: string;
  readonly tenantId: string;
  readonly targetType: 'user' | 'role' | 'relationship';
  readonly targetId: string;
  readonly patternType: 'permission' | 'resource' | 'all_writes';
  readonly permission?: PermissionId;
  readonly resource?: string;
  readonly scope: ScopeCode;
  readonly scopeTargetId: string;
  readonly reasonCode: string;
  readonly isSensitiveReason?: boolean;
  readonly validFrom?: Date;
  readonly validUntil?: Date;
  readonly revoked?: boolean;
}

export interface Delegation {
  readonly id: string;
  readonly delegatorId: string;
  readonly delegateId: string;
  readonly permissions: readonly PermissionId[];
  readonly scope: ScopeCode;
  readonly scopeTargetId: string;
  readonly validFrom?: Date;
  readonly validUntil?: Date;
  readonly delegatorHasPermissions: boolean;
  readonly delegatorHasSensitiveRole?: boolean;
  readonly isReDelegation?: boolean;
  readonly revoked?: boolean;
}

export interface SupportGrant {
  readonly id: string;
  readonly tenantId: string;
  readonly approvedBySchoolAdmin: boolean;
  readonly modules: readonly string[];
  readonly validUntil: Date;
  readonly revoked?: boolean;
}

export interface EmergencyAccessGrant {
  readonly id: string;
  readonly tenantId: string;
  readonly studentId: string;
  readonly reason: string;
  readonly validUntil: Date;
  readonly reviewed?: boolean;
}

export interface ApiClientGrant {
  readonly clientId: string;
  readonly tenantId: string;
  readonly scopes: readonly PermissionId[];
  readonly grantorPermissions: readonly PermissionId[];
  readonly actingAsUserId?: string;
  readonly hasExplicitUserDelegation?: boolean;
  readonly revoked?: boolean;
}

export interface AuthzSubject {
  readonly userId: string;
  readonly tenantId: string;
  readonly accountSuspended?: boolean;
  readonly membershipSuspended?: boolean;
  readonly sessionRevoked?: boolean;
  readonly hasMfa?: boolean;
  readonly stepUpVerifiedAt?: Date;
  readonly assuranceLevel?: GuardianAssuranceLevel;
  readonly roleAssignments: readonly RoleAssignment[];
  readonly relationships: readonly RelationshipTuple[];
  readonly explicitDenies?: readonly ExplicitDeny[];
  readonly delegations?: readonly Delegation[];
  readonly supportGrant?: SupportGrant;
  readonly emergencyGrants?: readonly EmergencyAccessGrant[];
  readonly apiClient?: ApiClientGrant;
  readonly impersonation?: {
    readonly realActorId: string;
    readonly targetUserId: string;
    readonly targetIsYoungStudent?: boolean;
    readonly writeApproved?: boolean;
  };
}

export interface AuthzResource {
  readonly type: string;
  readonly id?: string;
  readonly tenantId: string;
  readonly scope: ScopeNode;
  readonly state?: 'draft' | 'published' | 'approved' | 'closed';
  readonly holdActive?: boolean;
  readonly holdReasonCode?: string;
  readonly classification?: 'C1' | 'C2' | 'C3';
  readonly ownerId?: string;
  readonly creatorId?: string;
  readonly studentId?: string;
  readonly studentAge?: number;
  readonly majorityAge?: number;
  readonly isVault?: boolean;
  readonly data?: Readonly<Record<string, unknown>>;
  readonly aiPolicyDeniedFields?: readonly string[];
  readonly fileUrlExpiresAt?: Date;
  readonly fileUrlHasDecision?: boolean;
}

export type AuthzChannel = 'web' | 'mobile' | 'api' | 'ai' | 'export' | 'search' | 'notification';

export interface AuthzContext {
  readonly tenantId: string;
  readonly now: Date;
  readonly enabledModules?: readonly string[];
  readonly entitlements?: readonly string[];
  readonly killSwitches?: readonly string[];
  readonly channel?: AuthzChannel;
  readonly purpose?: string;
  readonly stepUpWindowMinutes?: number;
  readonly requiredGuardianAssurance?: GuardianAssuranceLevel;
  readonly majorityAllowsGuardianEducation?: boolean;
  readonly studentMinMessagingAge?: number;
  readonly guardianMessagingVisibility?: boolean;
  readonly exportRowCount?: number;
  readonly exportStepUpThreshold?: number;
  readonly conflictingStudentId?: string;
  readonly targetUserId?: string;
  readonly targetUserIsLastAdmin?: boolean;
  readonly requestedSelfAction?: boolean;
  readonly supportGrantMaxHours?: number;
  readonly mobileExportAllowed?: boolean;
  readonly mfaRequiredForSensitiveRoles?: boolean;
  readonly mfaRequiredRoleCategories?: readonly string[];
}

export interface AuthzRequest {
  readonly subject: AuthzSubject;
  readonly resource: AuthzResource;
  readonly action: PermissionId;
  readonly context: AuthzContext;
}

export interface DecisionStep {
  readonly step: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  readonly name: string;
  readonly passed: boolean;
  readonly reasonCode: string;
  readonly detail?: string;
}

export interface FieldMask {
  readonly hiddenFields: readonly string[];
  readonly maskedFields: readonly string[];
  readonly derivedFields: Readonly<Record<string, unknown>>;
  readonly appliedRestrictions: readonly FieldRestrictionId[];
}

export interface RowFilter {
  readonly tenantId: string;
  readonly scopes: readonly { readonly scope: ScopeCode; readonly targetId: string }[];
  readonly excludeVault: boolean;
  readonly publishedOnly?: boolean;
}

export interface AuthzObligations {
  readonly auditDecision: boolean;
  readonly auditReason?: string;
  readonly exportWatermark: boolean;
  readonly notifyDataOwner: boolean;
  readonly securityAlert: boolean;
  readonly impersonationBanner: boolean;
}

export interface AuthzDecision {
  readonly allowed: boolean;
  readonly httpStatusHint: 200 | 403 | 404;
  readonly primaryReasonCode: string;
  readonly reasons: readonly string[];
  readonly matchedGrant?: {
    readonly source: 'role' | 'relationship' | 'delegation' | 'support' | 'emergency' | 'api_client';
    readonly id: string;
    readonly scope: ScopeCode;
  };
  readonly matchedDeny?: {
    readonly id: string;
    readonly scope: ScopeCode;
    readonly reasonCode: string;
    readonly isSensitiveReason: boolean;
  };
  readonly rowFilter: RowFilter;
  readonly fieldMask: FieldMask;
  readonly obligations: AuthzObligations;
  readonly steps: readonly DecisionStep[];
}

export interface ExplainResult {
  readonly decision: AuthzDecision;
  readonly adminSummary: { readonly ar: string; readonly en: string };
  readonly userMessage: { readonly ar: string; readonly en: string };
  readonly vaultRedacted: boolean;
  readonly auditRequired: boolean;
}

export interface WhatIfAffectedUser {
  readonly userId: string;
  readonly currentAssignments: readonly RoleAssignment[];
}

export interface WhatIfInput {
  readonly tenantId: string;
  readonly actorId: string;
  readonly actorPermissions: readonly PermissionId[];
  readonly baseTemplateId?: RoleTemplateId;
  readonly proposedRoleName: string;
  readonly currentPermissions: readonly PermissionId[];
  readonly proposedPermissions: readonly PermissionId[];
  readonly scope: ScopeCode;
  readonly affectedUsers: readonly WhatIfAffectedUser[];
}

export interface WhatIfResult {
  readonly affectedUserCount: number;
  readonly gained: readonly PermissionId[];
  readonly lost: readonly PermissionId[];
  readonly guaranteeViolations: readonly string[];
  readonly dependencyViolations: readonly string[];
  readonly escalationViolations: readonly string[];
  readonly requiresApproval: boolean;
  readonly summary: { readonly ar: string; readonly en: string };
}

export interface ValidateExplicitDenyInput {
  readonly actorId: string;
  readonly actorPermissions: readonly PermissionId[];
  readonly targetUserId: string;
  readonly targetIsLastAdmin?: boolean;
  readonly deny: ExplicitDeny;
}

export interface ValidateCustomRoleInput {
  readonly actorId: string;
  readonly actorPermissions: readonly PermissionId[];
  readonly baseTemplateId?: RoleTemplateId;
  readonly permissions: readonly PermissionId[];
}

export interface PolicyValidationResult {
  readonly valid: boolean;
  readonly violations: readonly string[];
  readonly requiresSecondApproval: boolean;
}
