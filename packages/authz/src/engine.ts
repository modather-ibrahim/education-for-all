import { getPermission, isKnownPermission } from './catalog.js';
import { getRoleTemplate, resolveTemplateId } from './templates.js';
import {
  HIERARCHICAL_SCOPES,
  type AuthzDecision,
  type AuthzRequest,
  type DecisionStep,
  type ExplicitDeny,
  type FieldMask,
  type FieldRestrictionId,
  type HierarchicalScope,
  type PermissionDefinition,
  type RelationshipTuple,
  type RoleTemplateDefinition,
  type RoleTemplateId,
  type ScopeCode,
  type ScopeNode,
} from './types.js';

const HIER_RANK: Readonly<Record<HierarchicalScope, number>> = { T: 0, C: 1, P: 2, L: 3, D: 4, S: 5 };
const isHierarchical = (s: ScopeCode): s is HierarchicalScope => HIERARCHICAL_SCOPES.includes(s as HierarchicalScope);

const MFA_CATEGORY_TEMPLATES: Readonly<Record<string, ReadonlySet<RoleTemplateId>>> = {
  administration: new Set<RoleTemplateId>(['RT-P1', 'RT-P2', 'RT-01', 'RT-02', 'RT-03', 'RT-04', 'RT-05', 'RT-15', 'RT-21', 'RT-22']),
  finance: new Set<RoleTemplateId>(['RT-16', 'RT-17']),
  safeguarding: new Set<RoleTemplateId>(['RT-13']),
  clinic: new Set<RoleTemplateId>(['RT-14']),
};

function isMfaRequiredForGrant(req: AuthzRequest, perm: PermissionDefinition, grant: MatchedGrant): boolean {
  const tplId = grant.template?.id;
  // Owner-confirmed policy (TADR-13 + Vault): Vault roles (RT-13, RT-14) and Vault access always require MFA, even in lan.
  if (tplId === 'RT-13' || tplId === 'RT-14' || perm.isVault || req.resource.isVault) return true;
  if (req.context.mfaRequiredForSensitiveRoles === false) return false;
  if (grant.template?.requiresMfa === 'required') return true;
  const cats = req.context.mfaRequiredRoleCategories;
  if (tplId && cats && cats.length > 0) {
    return cats.some((cat) => MFA_CATEGORY_TEMPLATES[cat]?.has(tplId));
  }
  return false;
}

function withinWindow(now: Date, from?: Date, until?: Date): boolean {
  if (from && now.getTime() < from.getTime()) return false;
  if (until && now.getTime() > until.getTime()) return false;
  return true;
}

function scopeMatchesResource(scope: ScopeCode, targetId: string, node: ScopeNode, userId: string, ownerId?: string, studentId?: string): boolean {
  switch (scope) {
    case 'PLATFORM':
      return targetId === 'platform';
    case 'T':
      return node.tenantId === targetId;
    case 'C':
      return node.campusId === targetId;
    case 'P':
      return node.phaseId === targetId;
    case 'L':
      return node.levelId === targetId;
    case 'D':
      return node.departmentId === targetId;
    case 'S':
      return node.sectionId === targetId;
    case 'K':
      return node.courseId === targetId;
    case 'Q':
      return node.sessionId === targetId;
    case 'M':
      return (node.studentId ?? studentId) === targetId;
    case 'N':
      return node.caseId === targetId;
    case 'G':
      return (node.studentId ?? studentId) === targetId;
    case 'A':
      return node.accountId === targetId || node.applicantId === targetId;
    case 'O':
      return targetId === userId && (ownerId === userId || (node.studentId ?? studentId) === userId);
  }
}

function findMatchingRelationship(
  req: AuthzRequest,
  scope: ScopeCode,
  perm: PermissionDefinition,
  templateId?: RoleTemplateId,
): { ok: boolean; tuple?: RelationshipTuple } {
  const { subject, resource, context } = req;
  const active = subject.relationships.filter(
    (r) => !r.revoked && r.tenantId === context.tenantId && r.subjectId === subject.userId && withinWindow(context.now, r.validFrom, r.validUntil),
  );
  if (templateId === 'RT-14' && perm.isVault) {
    const care = active.find((r) => r.kind === 'cares_for' && r.targetId === resource.scope.campusId);
    return { ok: Boolean(care), tuple: care };
  }
  switch (scope) {
    case 'K': {
      const t = active.find((r) => r.kind === 'teaches' && r.targetId === resource.scope.courseId);
      return { ok: Boolean(t), tuple: t };
    }
    case 'Q': {
      const t = active.find((r) => r.kind === 'substitutes' && r.targetId === resource.scope.sessionId);
      return { ok: Boolean(t), tuple: t };
    }
    case 'M': {
      const sid = resource.studentId ?? resource.scope.studentId;
      const t = active.find((r) => r.kind === 'counsels' && r.targetId === sid);
      return { ok: Boolean(t), tuple: t };
    }
    case 'N': {
      const t = active.find((r) => r.kind === 'case_team' && r.targetId === resource.scope.caseId);
      return { ok: Boolean(t), tuple: t };
    }
    case 'G': {
      const sid = resource.studentId ?? resource.scope.studentId;
      const t = active.find((r) => r.kind === 'guardian_of' && r.targetId === sid);
      return { ok: Boolean(t), tuple: t };
    }
    case 'A': {
      const t = active.find(
        (r) =>
          (r.kind === 'pays_for' && r.targetId === resource.scope.accountId) ||
          (r.kind === 'applicant_guardian_of' && r.targetId === resource.scope.applicantId),
      );
      return { ok: Boolean(t), tuple: t };
    }
    case 'S': {
      if (templateId === 'RT-08') {
        const t = active.find((r) => r.kind === 'homeroom_of' && r.targetId === resource.scope.sectionId);
        return { ok: Boolean(t), tuple: t };
      }
      return { ok: true };
    }
    default:
      return { ok: true };
  }
}

function matchExplicitDeny(req: AuthzRequest, perm: PermissionDefinition): ExplicitDeny | undefined {
  const { subject, resource, context } = req;
  const fullRes = `${perm.module}.${perm.resource}`;
  for (const deny of subject.explicitDenies ?? []) {
    if (deny.revoked || deny.tenantId !== context.tenantId || !withinWindow(context.now, deny.validFrom, deny.validUntil)) continue;
    const targetHit =
      (deny.targetType === 'user' && deny.targetId === subject.userId) ||
      (deny.targetType === 'role' && subject.roleAssignments.some((ra) => !ra.suspended && (ra.roleId === deny.targetId || ra.templateId === deny.targetId))) ||
      (deny.targetType === 'relationship' && subject.relationships.some((r) => !r.revoked && `${r.kind}:${r.targetId}` === deny.targetId));
    if (!targetHit) continue;
    const patternHit =
      (deny.patternType === 'permission' && deny.permission === perm.id) ||
      (deny.patternType === 'resource' && deny.resource === fullRes) ||
      (deny.patternType === 'all_writes' && perm.isWrite);
    if (!patternHit) continue;
    if (scopeMatchesResource(deny.scope, deny.scopeTargetId, resource.scope, subject.userId, resource.ownerId, resource.studentId)) {
      return deny;
    }
  }
  for (const ra of subject.roleAssignments) {
    if (ra.suspended || !withinWindow(context.now, ra.validFrom, ra.validUntil)) continue;
    const tid = ra.templateId ?? resolveTemplateId(ra.roleId);
    if (tid === 'RT-O1' && perm.isWrite && scopeMatchesResource(ra.scope, ra.scopeTargetId, resource.scope, subject.userId, resource.ownerId, resource.studentId)) {
      return {
        id: ra.id,
        tenantId: context.tenantId,
        targetType: 'role',
        targetId: ra.roleId,
        patternType: 'all_writes',
        scope: ra.scope,
        scopeTargetId: ra.scopeTargetId,
        reasonCode: 'RT_O1_READ_ONLY',
        isSensitiveReason: false,
      };
    }
  }
  return undefined;
}

function buildFieldMask(req: AuthzRequest, perm: PermissionDefinition, matchedTemplateId?: RoleTemplateId): FieldMask {
  const hidden = new Set<string>();
  const masked = new Set<string>();
  const derived: Record<string, unknown> = {};
  const applied = new Set<FieldRestrictionId>();
  const tpl = matchedTemplateId;
  const academicStaff = new Set<RoleTemplateId | undefined>(['RT-04', 'RT-05', 'RT-06', 'RT-07', 'RT-08', 'RT-09', 'RT-10', 'RT-11', 'RT-12']);
  const teachingStaff = new Set<RoleTemplateId | undefined>(['RT-06', 'RT-07', 'RT-08', 'RT-09', 'RT-10']);

  if (tpl !== 'RT-15' && tpl !== 'RT-31' && req.resource.ownerId !== req.subject.userId) {
    applied.add('FR-01');
    masked.add('nationalId');
    hidden.add('nationalIdFull');
  }
  if (teachingStaff.has(tpl) || tpl === 'RT-19') {
    applied.add('FR-02');
    hidden.add('dateOfBirth');
    if (req.resource.studentAge !== undefined) derived['age'] = req.resource.studentAge;
  }
  if (tpl === 'RT-30') {
    applied.add('FR-03');
    hidden.add('otherGuardianContact');
    applied.add('FR-06');
    hidden.add('teacherPrivateNotes');
    applied.add('FR-07');
    hidden.add('otherStudentNames');
  }
  if (teachingStaff.has(tpl)) {
    applied.add('FR-04');
    hidden.add('homeAddress');
  }
  if (tpl !== 'RT-08' && tpl !== 'RT-15') {
    applied.add('FR-05');
    hidden.add('academicTrackBelief');
  }
  if (academicStaff.has(tpl)) {
    applied.add('FR-08');
    hidden.add('financialNotes');
    hidden.add('feeBalance');
  }
  if (tpl === 'RT-31') {
    applied.add('FR-09');
    hidden.add('otherStudentPhoto');
    applied.add('FR-06');
    hidden.add('teacherPrivateNotes');
  }
  if (tpl !== 'RT-02' && tpl !== 'RT-15' && tpl !== 'RT-21') {
    applied.add('FR-10');
    hidden.add('govxExternalId');
  }
  if (tpl !== 'RT-13') {
    applied.add('FR-12');
    hidden.add('safeguardingReporter');
  }
  if (req.context.channel === 'ai') {
    for (const f of req.resource.aiPolicyDeniedFields ?? []) hidden.add(f);
  }
  if (req.resource.holdActive) {
    derived['holdActive'] = true;
    if (req.resource.holdReasonCode) derived['holdReasonCode'] = req.resource.holdReasonCode;
  }
  return {
    hiddenFields: [...hidden],
    maskedFields: [...masked],
    derivedFields: derived,
    appliedRestrictions: [...applied],
  };
}

interface MatchedGrant {
  readonly source: 'role' | 'relationship' | 'delegation' | 'support' | 'emergency' | 'api_client';
  readonly id: string;
  readonly scope: ScopeCode;
  readonly targetId: string;
  readonly template?: RoleTemplateDefinition;
  readonly relationship?: RelationshipTuple;
}

function violatesNeverGrants(tpl: RoleTemplateDefinition, perm: PermissionDefinition, scope: ScopeCode): boolean {
  const ng = tpl.neverGrants;
  if (ng.noVault && perm.isVault) return true;
  if (ng.noTenantData && scope !== 'PLATFORM') return true;
  if (ng.forbiddenPermissions?.includes(perm.id)) return true;
  if (ng.forbiddenModules?.includes(perm.module)) return true;
  if (ng.forbiddenActions?.includes(perm.action)) return true;
  return false;
}

function findMatchingGrant(req: AuthzRequest, perm: PermissionDefinition): { grant?: MatchedGrant; denyReason?: string } {
  const { subject, resource, context } = req;
  let lastDenyReason: string | undefined;
  let outOfScopeMatch = false;

  // Emergency access grant (T100 §12.2: short-lived <= 60m, assigned campus duty/clinic staff only, AZT-18)
  if (perm.id === 'wellbeing.health.emergency_access') {
    const emergencyRoles = new Set<RoleTemplateId>(['RT-02', 'RT-04', 'RT-05', 'RT-13', 'RT-14']);
    const isEligibleStaff = subject.roleAssignments.some((ra) => {
      if (ra.suspended || !withinWindow(context.now, ra.validFrom, ra.validUntil)) return false;
      const tid = ra.templateId ?? resolveTemplateId(ra.roleId);
      return (
        tid !== undefined &&
        emergencyRoles.has(tid) &&
        scopeMatchesResource(ra.scope, ra.scopeTargetId, resource.scope, subject.userId, resource.ownerId, resource.studentId)
      );
    });
    const maxEmergencyMs = 60 * 60_000;
    const emg = isEligibleStaff
      ? (subject.emergencyGrants ?? []).find(
          (e) =>
            e.tenantId === context.tenantId &&
            e.studentId === (resource.studentId ?? resource.scope.studentId) &&
            !e.reviewed &&
            e.reason.trim().length > 0 &&
            e.validUntil.getTime() >= context.now.getTime() &&
            e.validUntil.getTime() - context.now.getTime() <= maxEmergencyMs,
        )
      : undefined;
    if (emg) return { grant: { source: 'emergency', id: emg.id, scope: 'C', targetId: resource.scope.campusId ?? emg.studentId } };
  }

  // Active role assignments (union across assignments)
  for (const ra of subject.roleAssignments) {
    if (ra.suspended || !withinWindow(context.now, ra.validFrom, ra.validUntil)) continue;
    const tplId = ra.templateId ?? resolveTemplateId(ra.roleId);
    const tpl = tplId ? getRoleTemplate(tplId) : undefined;
    if (tplId === 'RT-P2') {
      const sg = subject.supportGrant;
      const maxMs = (context.supportGrantMaxHours ?? 72) * 3600_000;
      if (!sg || sg.revoked || sg.tenantId !== context.tenantId || !sg.approvedBySchoolAdmin || sg.validUntil.getTime() < context.now.getTime() || sg.validUntil.getTime() - context.now.getTime() > maxMs || !sg.modules.includes(perm.module) || perm.isVault) {
        lastDenyReason = 'SUPPORT_ACCESS_DENIED';
        continue;
      }
      if (tpl?.grants.some((gr) => gr.permission === perm.id) && scopeMatchesResource(ra.scope, ra.scopeTargetId, resource.scope, subject.userId, resource.ownerId, resource.studentId)) {
        return { grant: { source: 'support', id: sg.id, scope: ra.scope, targetId: ra.scopeTargetId, template: tpl } };
      }
      continue;
    }

    if (tpl && violatesNeverGrants(tpl, perm, ra.scope)) {
      lastDenyReason = 'NEVER_GRANTS_INVARIANT';
      continue;
    }
    if (!tpl && perm.isVault) {
      lastDenyReason = 'NEVER_GRANTS_INVARIANT';
      continue;
    }

    const grantScope = ra.customPermissions
      ? (ra.customPermissions.includes(perm.id) ? ra.scope : undefined)
      : tpl?.grants.find((gr) => gr.permission === perm.id)?.scope;
    if (!grantScope) continue;

    // Never allow hierarchical role to implicitly satisfy a Vault or incompatible relationship grant unless scope matches.
    const scopeCompatible =
      ra.scope === grantScope ||
      (isHierarchical(ra.scope) && isHierarchical(grantScope) && HIER_RANK[ra.scope] <= HIER_RANK[grantScope] && !perm.isVault);
    if (!scopeCompatible) continue;
    if (!scopeMatchesResource(ra.scope, ra.scopeTargetId, resource.scope, subject.userId, resource.ownerId, resource.studentId)) {
      outOfScopeMatch = true;
      continue;
    }

    const rel = findMatchingRelationship(req, grantScope, perm, tplId);
    if (!rel.ok) continue;
    return { grant: { source: 'role', id: ra.id, scope: ra.scope, targetId: ra.scopeTargetId, template: tpl, relationship: rel.tuple } };
  }

  // Active delegations (AZT-31, T100 §12.5)
  for (const del of subject.delegations ?? []) {
    if (del.revoked || del.delegateId !== subject.userId || !withinWindow(context.now, del.validFrom, del.validUntil)) continue;
    if (!del.permissions.includes(perm.id)) continue;
    if (!del.delegatorHasPermissions || del.isReDelegation || perm.isVault) {
      lastDenyReason = 'DELEGATION_POLICY_VIOLATION';
      continue;
    }
    if (perm.module === 'finance' && perm.action === 'approve') {
      const hasApproverRole = subject.roleAssignments.some((ra) => {
        if (ra.suspended || !withinWindow(context.now, ra.validFrom, ra.validUntil)) return false;
        return (ra.templateId ?? resolveTemplateId(ra.roleId)) === 'RT-17';
      });
      if (!del.delegatorHasSensitiveRole || !hasApproverRole) {
        lastDenyReason = 'DELEGATION_POLICY_VIOLATION';
        continue;
      }
    }
    if (scopeMatchesResource(del.scope, del.scopeTargetId, resource.scope, subject.userId, resource.ownerId, resource.studentId)) {
      return { grant: { source: 'delegation', id: del.id, scope: del.scope, targetId: del.scopeTargetId } };
    }
  }

  // API client key (AZT-36, AZT-37)
  if (subject.apiClient && !subject.apiClient.revoked && subject.apiClient.tenantId === context.tenantId) {
    const client = subject.apiClient;
    if (client.scopes.includes(perm.id) && client.grantorPermissions.includes(perm.id)) {
      return { grant: { source: 'api_client', id: client.clientId, scope: 'T', targetId: client.tenantId } };
    }
  }

  if (lastDenyReason) return { denyReason: lastDenyReason };
  if (outOfScopeMatch && resource.id) return { denyReason: 'OUT_OF_SCOPE_404' };
  return {};
}

function checkConditions(req: AuthzRequest, perm: PermissionDefinition, grant: MatchedGrant): string | undefined {
  const { subject, resource, context } = req;
  if (resource.fileUrlHasDecision === false || (resource.fileUrlExpiresAt && resource.fileUrlExpiresAt.getTime() < context.now.getTime())) {
    return 'FILE_URL_INVALID_OR_EXPIRED';
  }
  if (isMfaRequiredForGrant(req, perm, grant) && !subject.hasMfa) {
    return 'MFA_REQUIRED';
  }

  const needsStepUp =
    (perm.requiresStepUp && grant.source !== 'emergency') ||
    (perm.action === 'export' && (context.exportRowCount ?? 0) > (context.exportStepUpThreshold ?? 100));
  if (needsStepUp) {
    const winMs = (context.stepUpWindowMinutes ?? 15) * 60_000;
    if (!subject.stepUpVerifiedAt || context.now.getTime() - subject.stepUpVerifiedAt.getTime() > winMs) {
      return 'STEP_UP_REQUIRED';
    }
  }
  if (perm.isVault || resource.isVault) {
    if (context.channel === 'ai' || subject.impersonation) return 'VAULT_FORBIDDEN_ON_CHANNEL';
    if (!context.purpose || !context.purpose.trim()) return 'VAULT_PURPOSE_REQUIRED';
  }
  if (subject.impersonation) {
    if (perm.isWrite && !subject.impersonation.writeApproved) return 'IMPERSONATION_READ_ONLY';
    if (subject.impersonation.targetIsYoungStudent && perm.module === 'family' && perm.resource === 'message') {
      return 'IMPERSONATION_MESSAGING_DENIED';
    }
  }
  if (resource.state === 'closed' && perm.isWrite) return 'ACADEMIC_YEAR_CLOSED';

  const tplId = grant.template?.id;
  if ((tplId === 'RT-30' || tplId === 'RT-31') && resource.state !== 'published' && (perm.id === 'academic.grade.view' || perm.id === 'academic.report_card.view' || perm.id === 'academic.content.view')) {
    return 'UNPUBLISHED_RESOURCE';
  }
  if (resource.type === 'academic.report_card' && resource.holdActive && (tplId === 'RT-30' || tplId === 'RT-31')) {
    return resource.holdReasonCode ?? 'REPORT_CARD_HOLD';
  }
  if (tplId === 'RT-30' && grant.relationship?.kind === 'guardian_of') {
    const rel = grant.relationship;
    if (rel.custodyRestricted && perm.id === 'transport.pickup.approve') return 'CUSTODY_RESTRICTED_PICKUP';
    if (perm.id === 'transport.pickup.approve' && !rel.rights?.includes('pickup')) return 'GUARDIAN_RIGHT_MISSING';
    if (perm.id === 'wellbeing.health.view' && !rel.rights?.includes('health_consent')) return 'GUARDIAN_RIGHT_MISSING';
    if (perm.id === 'finance.statement.view' && !rel.rights?.includes('financial') && !subject.relationships.some((r) => !r.revoked && r.kind === 'pays_for')) {
      return 'GUARDIAN_RIGHT_MISSING';
    }
    const age = resource.studentAge ?? rel.studentAge;
    const maj = resource.majorityAge ?? rel.majorityAge ?? 18;
    if (age !== undefined && age >= maj) {
      if (perm.module === 'academic' || perm.module === 'attendance') {
        if (!context.majorityAllowsGuardianEducation) return 'STUDENT_MAJORITY_REACHED';
      } else {
        return 'STUDENT_MAJORITY_REACHED';
      }
    }
    if ((perm.id === 'trust.consent.create' || perm.id === 'family.contract.assign' || perm.id === 'admissions.withdrawal.create') && (subject.assuranceLevel ?? 0) < (context.requiredGuardianAssurance ?? 2)) {
      return 'GUARDIAN_ASSURANCE_TOO_LOW';
    }
  }
  if (tplId === 'RT-31' && perm.id === 'family.message.create' && (resource.studentAge ?? 0) < (context.studentMinMessagingAge ?? 13)) {
    return 'UNDERAGE_STUDENT_MESSAGING';
  }
  if (context.channel === 'mobile' && perm.action === 'export' && !context.mobileExportAllowed) return 'MOBILE_EXPORT_DISABLED';
  if (perm.sodRules.includes('SOD-1') || perm.sodRules.includes('SOD-3')) {
    if (!resource.creatorId) return 'SOD_CREATOR_UNVERIFIED';
    if (resource.creatorId === subject.userId) return 'SOD_SELF_APPROVAL_DENIED';
  }
  if (perm.sodRules.includes('SOD-3') && context.conflictingStudentId && context.conflictingStudentId === resource.studentId) return 'SOD_CONFLICT_OF_INTEREST';
  if (['authz.assignment.assign', 'authz.assignment.archive', 'authz.deny.create', 'authz.deny.archive', 'iam.account.suspend', 'iam.account.reset_mfa'].includes(perm.id) && (context.requestedSelfAction || context.targetUserId === subject.userId)) {
    return 'SELF_PRIVILEGE_MODIFICATION_DENIED';
  }
  if (perm.id === 'authz.deny.create' && context.targetUserIsLastAdmin) return 'LAST_ADMIN_LOCKOUT_DENIED';
  return undefined;
}

export function evaluate(req: AuthzRequest, _options?: { readonly trace?: boolean }): AuthzDecision {
  const steps: DecisionStep[] = [];
  const finish = (
    allowed: boolean,
    httpStatusHint: 200 | 403 | 404,
    primaryReasonCode: string,
    extra: Partial<Pick<AuthzDecision, 'matchedGrant' | 'matchedDeny'>> = {},
    perm?: PermissionDefinition,
    grant?: MatchedGrant,
  ): AuthzDecision => {
    const stepNames = [
      'tenant_boundary',
      'entitlement_flags',
      'explicit_deny',
      'grant_resolution',
      'conditions',
      'field_row_masks',
      'obligations',
    ] as const;
    while (steps.length < 7) {
      const idx = steps.length as 0 | 1 | 2 | 3 | 4 | 5 | 6;
      steps.push({
        step: (idx + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7,
        name: stepNames[idx],
        passed: false,
        reasonCode: 'SKIPPED_AFTER_DENY',
      });
    }
    const fieldMask = perm ? buildFieldMask(req, perm, grant?.template?.id) : { hiddenFields: [], maskedFields: [], derivedFields: {}, appliedRestrictions: [] };
    const isVault = Boolean(perm?.isVault || req.resource.isVault);
    return {
      allowed,
      httpStatusHint,
      primaryReasonCode,
      reasons: [primaryReasonCode],
      ...extra,
      rowFilter: {
        tenantId: req.context.tenantId || req.subject.tenantId,
        scopes: grant ? [{ scope: grant.scope, targetId: grant.targetId }] : [],
        excludeVault: !(allowed && isVault),
        publishedOnly: grant?.template?.id === 'RT-30' || grant?.template?.id === 'RT-31',
      },
      fieldMask,
      obligations: {
        auditDecision: Boolean(allowed && (isVault || perm?.sensitivity === 'sensitive' || perm?.action === 'export' || req.subject.impersonation || req.subject.supportGrant)),
        auditReason: req.context.purpose,
        exportWatermark: Boolean(allowed && (perm?.action === 'export' || req.context.channel === 'export')),
        notifyDataOwner: Boolean(allowed && perm?.id === 'wellbeing.health.emergency_access'),
        securityAlert: Boolean(allowed && perm?.id === 'wellbeing.health.emergency_access'),
        impersonationBanner: Boolean(req.subject.impersonation),
      },
      steps,
    };
  };

  // Step 1: Tenant boundary & session validity
  if (req.subject.tenantId && req.resource.tenantId && req.subject.tenantId !== req.resource.tenantId) {
    steps.push({ step: 1, name: 'tenant_boundary', passed: false, reasonCode: 'TENANT_MISMATCH_404' });
    return finish(false, 404, 'TENANT_MISMATCH_404');
  }
  if (!req.context.tenantId || !req.resource.tenantId || req.context.tenantId !== req.subject.tenantId) {
    steps.push({ step: 1, name: 'tenant_boundary', passed: false, reasonCode: 'TENANT_CONTEXT_INVALID' });
    return finish(false, 403, 'TENANT_CONTEXT_INVALID');
  }
  if (req.subject.accountSuspended || req.subject.membershipSuspended || req.subject.sessionRevoked) {
    steps.push({ step: 1, name: 'tenant_boundary', passed: false, reasonCode: 'SESSION_OR_ACCOUNT_REVOKED' });
    return finish(false, 403, 'SESSION_OR_ACCOUNT_REVOKED');
  }
  if (!isKnownPermission(req.action)) {
    steps.push({ step: 1, name: 'tenant_boundary', passed: false, reasonCode: 'UNKNOWN_PERMISSION' });
    return finish(false, 403, 'UNKNOWN_PERMISSION');
  }
  const perm = getPermission(req.action)!;
  steps.push({ step: 1, name: 'tenant_boundary', passed: true, reasonCode: 'TENANT_OK' });

  // Step 2: Entitlements, modules & kill switches
  const kills = new Set(req.context.killSwitches ?? []);
  if (kills.has(perm.module) || kills.has(perm.id) || kills.has(`${perm.module}.${perm.resource}`)) {
    steps.push({ step: 2, name: 'entitlement_flags', passed: false, reasonCode: 'KILL_SWITCH_ACTIVE' });
    return finish(false, 403, 'KILL_SWITCH_ACTIVE', {}, perm);
  }
  const isCoreSafety = perm.id === 'wellbeing.safeguarding.create' || perm.id === 'wellbeing.health.view_alert';
  if (!req.context.enabledModules || (!isCoreSafety && !req.context.enabledModules.includes(perm.module))) {
    steps.push({ step: 2, name: 'entitlement_flags', passed: false, reasonCode: 'MODULE_DISABLED' });
    return finish(false, 403, 'MODULE_DISABLED', {}, perm);
  }
  if (!req.context.entitlements || (!isCoreSafety && !req.context.entitlements.includes(perm.module))) {
    steps.push({ step: 2, name: 'entitlement_flags', passed: false, reasonCode: 'MODULE_NOT_ENTITLED' });
    return finish(false, 403, 'MODULE_NOT_ENTITLED', {}, perm);
  }
  if (req.subject.apiClient?.actingAsUserId && !req.subject.apiClient.hasExplicitUserDelegation) {
    steps.push({ step: 2, name: 'entitlement_flags', passed: false, reasonCode: 'API_CLIENT_IMPERSONATION_DENIED' });
    return finish(false, 403, 'API_CLIENT_IMPERSONATION_DENIED', {}, perm);
  }
  steps.push({ step: 2, name: 'entitlement_flags', passed: true, reasonCode: 'ENTITLEMENT_OK' });

  // Step 3: Scoped explicit deny
  const deny = matchExplicitDeny(req, perm);
  if (deny) {
    steps.push({ step: 3, name: 'explicit_deny', passed: false, reasonCode: deny.reasonCode });
    return finish(false, 403, deny.reasonCode, { matchedDeny: { id: deny.id, scope: deny.scope, reasonCode: deny.reasonCode, isSensitiveReason: Boolean(deny.isSensitiveReason) } }, perm);
  }
  steps.push({ step: 3, name: 'explicit_deny', passed: true, reasonCode: 'NO_DENY' });

  // Step 4: Grant resolution
  const { grant, denyReason } = findMatchingGrant(req, perm);
  if (!grant) {
    const code = denyReason ?? 'DEFAULT_DENY_NO_GRANT';
    const hint: 403 | 404 = code === 'OUT_OF_SCOPE_404' ? 404 : 403;
    steps.push({ step: 4, name: 'grant_resolution', passed: false, reasonCode: code });
    return finish(false, hint, code, {}, perm);
  }
  steps.push({ step: 4, name: 'grant_resolution', passed: true, reasonCode: 'GRANT_MATCHED', detail: grant.id });

  // Step 5: Conditions & attributes
  const condFailure = checkConditions(req, perm, grant);
  if (condFailure) {
    steps.push({ step: 5, name: 'conditions', passed: false, reasonCode: condFailure });
    return finish(false, 403, condFailure, { matchedGrant: { source: grant.source, id: grant.id, scope: grant.scope } }, perm, grant);
  }
  steps.push({ step: 5, name: 'conditions', passed: true, reasonCode: 'CONDITIONS_OK' });

  // Step 6 & 7: Field masks, row filter & obligations
  steps.push({ step: 6, name: 'field_row_masks', passed: true, reasonCode: 'MASKS_APPLIED' });
  steps.push({ step: 7, name: 'obligations', passed: true, reasonCode: 'ALLOW' });
  return finish(true, 200, 'ALLOW', { matchedGrant: { source: grant.source, id: grant.id, scope: grant.scope } }, perm, grant);
}
