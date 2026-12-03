import { describe, expect, it } from 'vitest';
import {
  PERMISSIONS,
  RESOURCES,
  ROLE_TEMPLATES,
  evaluate,
  getPermission,
  getRoleTemplate,
  isKnownPermission,
  resolveTemplateId,
} from '../src/index.js';
import type {
  AuthzRequest,
  LiveRelationshipKind,
  PermissionDefinition,
  RelationshipTuple,
  RoleTemplateDefinition,
  RoleTemplateId,
  ScopeCode,
  ScopeNode,
} from '../src/types.js';

const EXPECTED_TEMPLATE_IDS: readonly RoleTemplateId[] = [
  'RT-P1',
  'RT-P2',
  'RT-01',
  'RT-02',
  'RT-03',
  'RT-04',
  'RT-05',
  'RT-06',
  'RT-07',
  'RT-08',
  'RT-09',
  'RT-10',
  'RT-11',
  'RT-12',
  'RT-13',
  'RT-14',
  'RT-15',
  'RT-16',
  'RT-17',
  'RT-18',
  'RT-19',
  'RT-20',
  'RT-21',
  'RT-22',
  'RT-23',
  'RT-30',
  'RT-31',
  'RT-32',
  'RT-33',
  'RT-O1',
];

const TENANT_A = 'tenant-a';
const TENANT_B = 'tenant-b';
const NOW = new Date('2026-12-01T10:00:00Z');
const RECENT_STEP_UP = new Date('2026-12-01T09:55:00Z');
const FUTURE = new Date('2027-06-01T00:00:00Z');
const PAST = new Date('2026-01-01T00:00:00Z');

const IN_SCOPE_NODE: ScopeNode = {
  tenantId: TENANT_A,
  campusId: 'campus-1',
  phaseId: 'phase-1',
  levelId: 'level-1',
  departmentId: 'dept-1',
  sectionId: 'section-1',
  courseId: 'course-1',
  sessionId: 'session-1',
  studentId: 'student-1',
  caseId: 'case-1',
  accountId: 'account-1',
  applicantId: 'applicant-1',
};

const SIBLING_SCOPE_NODE: ScopeNode = {
  tenantId: TENANT_A,
  campusId: 'campus-2',
  phaseId: 'phase-2',
  levelId: 'level-2',
  departmentId: 'dept-2',
  sectionId: 'section-2',
  courseId: 'course-2',
  sessionId: 'session-2',
  studentId: 'student-2',
  caseId: 'case-2',
  accountId: 'account-2',
  applicantId: 'applicant-2',
};

const CROSS_TENANT_SCOPE_NODE: ScopeNode = {
  tenantId: TENANT_B,
  campusId: 'campus-1',
  phaseId: 'phase-1',
  levelId: 'level-1',
  departmentId: 'dept-1',
  sectionId: 'section-1',
  courseId: 'course-1',
  sessionId: 'session-1',
  studentId: 'student-1',
  caseId: 'case-1',
  accountId: 'account-1',
  applicantId: 'applicant-1',
};

function scopeTargetIdFor(scope: ScopeCode, userId: string, moduleName: string): string {
  switch (scope) {
    case 'PLATFORM':
      return 'platform';
    case 'T':
      return TENANT_A;
    case 'C':
      return 'campus-1';
    case 'P':
      return 'phase-1';
    case 'L':
      return 'level-1';
    case 'D':
      return 'dept-1';
    case 'S':
      return 'section-1';
    case 'K':
      return 'course-1';
    case 'Q':
      return 'session-1';
    case 'M':
      return 'student-1';
    case 'N':
      return 'case-1';
    case 'G':
      return 'student-1';
    case 'A':
      return moduleName === 'admissions' ? 'applicant-1' : 'account-1';
    case 'O':
      return userId;
  }
}

function buildRelationships(
  userId: string,
  tenantId: string,
  templateId: RoleTemplateId,
): readonly RelationshipTuple[] {
  const mk = (
    kind: LiveRelationshipKind,
    targetId: string,
    extra?: Partial<RelationshipTuple>,
  ): RelationshipTuple => ({
    kind,
    subjectId: userId,
    targetId,
    tenantId,
    validFrom: PAST,
    validUntil: FUTURE,
    revoked: false,
    ...extra,
  });

  const base: RelationshipTuple[] = [
    mk('teaches', 'course-1'),
    mk('substitutes', 'session-1'),
    mk('homeroom_of', 'section-1'),
    mk('heads', 'dept-1'),
    mk('counsels', 'student-1'),
    mk('case_team', 'case-1'),
    mk('cares_for', 'campus-1'),
    mk('guardian_of', 'student-1', {
      rights: ['academic_view', 'financial', 'pickup', 'health_consent'],
      custodyRestricted: false,
      studentAge: 15,
      majorityAge: 18,
    }),
    mk('pays_for', 'account-1'),
    mk('applicant_guardian_of', 'applicant-1'),
  ];

  if (templateId === 'RT-05') {
    base.push(mk('heads', 'phase-1'));
  }

  return base;
}

function desiredResourceState(permission: PermissionDefinition): 'draft' | 'published' {
  if (
    permission.action === 'edit' ||
    permission.action === 'publish' ||
    permission.action === 'approve' ||
    permission.action === 'create'
  ) {
    return 'draft';
  }
  return 'published';
}

function broaderScopeNodeFor(scope: ScopeCode): ScopeNode {
  switch (scope) {
    case 'C':
      return { tenantId: TENANT_A };
    case 'P':
      return { tenantId: TENANT_A, campusId: 'campus-1' };
    case 'L':
      return { tenantId: TENANT_A, campusId: 'campus-1', phaseId: 'phase-1' };
    case 'D':
      return { tenantId: TENANT_A, campusId: 'campus-1', phaseId: 'phase-1', levelId: 'level-1' };
    case 'S':
      return { tenantId: TENANT_A, campusId: 'campus-1', phaseId: 'phase-1', levelId: 'level-1', departmentId: 'dept-1' };
    default:
      return { tenantId: TENANT_A };
  }
}

function buildMatrixRequest(
  template: RoleTemplateDefinition,
  permission: PermissionDefinition,
  scope: ScopeCode,
  mode: 'in_scope' | 'sibling_scope' | 'broader_scope' | 'cross_tenant',
): AuthzRequest {
  const userId = scope === 'O' ? 'student-1' : `user-${template.id.toLowerCase()}`;
  const subjectTenant = template.id === 'RT-P1' && mode !== 'cross_tenant' ? TENANT_A : TENANT_A;
  const resourceTenant = mode === 'cross_tenant' ? TENANT_B : TENANT_A;
  const resourceScope =
    mode === 'cross_tenant'
      ? CROSS_TENANT_SCOPE_NODE
      : mode === 'sibling_scope'
        ? SIBLING_SCOPE_NODE
        : mode === 'broader_scope'
          ? broaderScopeNodeFor(scope)
          : IN_SCOPE_NODE;

  const targetId = scopeTargetIdFor(scope, userId, permission.module);

  return {
    subject: {
      userId,
      tenantId: subjectTenant,
      hasMfa: true,
      stepUpVerifiedAt: RECENT_STEP_UP,
      assuranceLevel: 3,
      roleAssignments: [
        {
          id: `ra-${template.id}`,
          roleId: `role-${template.id}`,
          templateId: template.id,
          scope,
          scopeTargetId: targetId,
          validFrom: PAST,
          validUntil: FUTURE,
        },
      ],
      relationships: buildRelationships(userId, subjectTenant, template.id),
      supportGrant:
        template.id === 'RT-P2'
          ? {
              id: 'support-1',
              tenantId: subjectTenant,
              approvedBySchoolAdmin: true,
              modules: [permission.module],
              validUntil: new Date(NOW.getTime() + 24 * 3600_000),
            }
          : undefined,
      emergencyGrants:
        permission.action === 'emergency_access'
          ? [
              {
                id: 'emerg-1',
                tenantId: subjectTenant,
                studentId: 'student-1',
                reason: 'MEDICAL_EMERGENCY',
                validUntil: FUTURE,
              },
            ]
          : undefined,
    },
    resource: {
      type: `${permission.module}.${permission.resource}`,
      id: 'res-1',
      tenantId: resourceTenant,
      scope: resourceScope,
      state: desiredResourceState(permission),
      holdActive: false,
      classification: permission.isVault ? 'C3' : permission.sensitivity === 'sensitive' ? 'C2' : 'C1',
      ownerId: mode === 'in_scope' ? userId : 'other-owner',
      creatorId: 'other-creator',
      studentId: mode === 'in_scope' ? 'student-1' : 'student-2',
      studentAge: 15,
      majorityAge: 18,
      isVault: permission.isVault,
    },
    action: permission.id,
    context: {
      tenantId: subjectTenant,
      now: NOW,
      enabledModules: [permission.module],
      entitlements: [permission.module],
      channel: 'web',
      purpose: 'authorized_operation',
      stepUpWindowMinutes: 15,
      requiredGuardianAssurance: 2,
      majorityAllowsGuardianEducation: true,
      studentMinMessagingAge: 13,
      supportGrantMaxHours: 72,
    },
  };
}

describe('T100 §6-§7 Closed Catalog & 267 x 30 Matrix', () => {
  it('defines exact catalog counts: 105 resources, 267 permissions, 30 role templates', () => {
    expect(RESOURCES).toHaveLength(105);
    expect(PERMISSIONS).toHaveLength(267);
    expect(ROLE_TEMPLATES).toHaveLength(30);

    const uniqueResources = new Set(RESOURCES);
    expect(uniqueResources.size).toBe(105);

    const uniquePermissionIds = new Set(PERMISSIONS.map((p) => p.id));
    expect(uniquePermissionIds.size).toBe(267);

    const templateIds = ROLE_TEMPLATES.map((t) => t.id);
    expect(new Set(templateIds)).toEqual(new Set(EXPECTED_TEMPLATE_IDS));
  });

  it('formats every permission ID as <module>.<resource>.<action> and aligns with RESOURCES', () => {
    expect(RESOURCES).toHaveLength(105);
    expect(PERMISSIONS).toHaveLength(267);

    const resourceSet = new Set(RESOURCES);
    const coveredResources = new Set<string>();

    for (const perm of PERMISSIONS) {
      expect(perm.id).toMatch(/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/);
      expect(perm.id).toBe(`${perm.module}.${perm.resource}.${perm.action}`);
      const fullResource = `${perm.module}.${perm.resource}`;
      expect(resourceSet.has(fullResource)).toBe(true);
      coveredResources.add(fullResource);
      expect(perm.allowedScopes.length).toBeGreaterThan(0);
      expect(perm.labelAr.trim().length).toBeGreaterThan(0);
      expect(perm.labelEn.trim().length).toBeGreaterThan(0);
      expect(isKnownPermission(perm.id)).toBe(true);
      expect(getPermission(perm.id)?.id).toBe(perm.id);
    }

    expect(coveredResources.size).toBe(105);
    expect(isKnownPermission('nonexistent.resource.action')).toBe(false);
    expect(getPermission('nonexistent.resource.action')).toBeUndefined();
  });

  it('resolves all 30 role templates via getRoleTemplate and resolveTemplateId', () => {
    expect(ROLE_TEMPLATES).toHaveLength(30);

    for (const expectedId of EXPECTED_TEMPLATE_IDS) {
      const tpl = getRoleTemplate(expectedId);
      expect(tpl).toBeDefined();
      expect(tpl?.id).toBe(expectedId);
      expect(resolveTemplateId(expectedId)).toBe(expectedId);
    }
    expect(resolveTemplateId('UNKNOWN_ROLE')).toBeUndefined();
  });

  it('evaluates every cell of the 267 x 30 matrix (8,010 combinations)', () => {
    expect(PERMISSIONS).toHaveLength(267);
    expect(ROLE_TEMPLATES).toHaveLength(30);

    let cellCount = 0;

    for (const template of ROLE_TEMPLATES) {
      const grantMap = new Map(template.grants.map((g) => [g.permission, g]));

      for (const permission of PERMISSIONS) {
        cellCount += 1;
        const grant = grantMap.get(permission.id);

        if (grant) {
          expect(permission.allowedScopes).toContain(grant.scope);

          const inScopeReq = buildMatrixRequest(template, permission, grant.scope, 'in_scope');
          const inScopeRes = evaluate(inScopeReq);
          expect(
            inScopeRes.allowed,
            `Expected ALLOW for ${template.id} on ${permission.id} at scope ${grant.scope}, got ${inScopeRes.primaryReasonCode}`,
          ).toBe(true);

          if (grant.scope !== 'PLATFORM' && grant.scope !== 'T') {
            const siblingReq = buildMatrixRequest(template, permission, grant.scope, 'sibling_scope');
            const siblingRes = evaluate(siblingReq);
            expect(
              siblingRes.allowed,
              `Expected DENY on sibling scope for ${template.id} on ${permission.id}`,
            ).toBe(false);
          }

          if (['C', 'P', 'L', 'D', 'S'].includes(grant.scope)) {
            const broaderReq = buildMatrixRequest(template, permission, grant.scope, 'broader_scope');
            const broaderRes = evaluate(broaderReq);
            expect(
              broaderRes.allowed,
              `Expected DENY on broader scope for ${template.id} on ${permission.id} (${grant.scope})`,
            ).toBe(false);
          }

          const crossTenantReq = buildMatrixRequest(
            template,
            permission,
            grant.scope,
            'cross_tenant',
          );
          const crossTenantRes = evaluate(crossTenantReq);
          expect(crossTenantRes.allowed).toBe(false);
          expect(crossTenantRes.httpStatusHint).toBe(404);
        } else {
          const fallbackScope = permission.allowedScopes[0] ?? 'C';
          const ungrantedReq = buildMatrixRequest(
            template,
            permission,
            fallbackScope,
            'in_scope',
          );
          const ungrantedRes = evaluate(ungrantedReq);
          expect(
            ungrantedRes.allowed,
            `Expected default DENY for ${template.id} on ungranted ${permission.id}`,
          ).toBe(false);
        }
      }
    }

    expect(cellCount).toBe(8010);
  });

  it('enforces independent T100 §7 neverGrants spec invariants on every role template (non-circular)', () => {
    expect(ROLE_TEMPLATES).toHaveLength(30);
    expect(PERMISSIONS).toHaveLength(267);

    const permMap = new Map(PERMISSIONS.map((p) => [p.id, p]));

    // Independent spec table derived directly from T100 §7 (NOT read from template.neverGrants).
    const SPEC_INVARIANTS: Partial<
      Record<
        RoleTemplateId,
        {
          readonly noVault?: boolean;
          readonly noWrites?: boolean;
          readonly platformOnly?: boolean;
          readonly forbiddenModules?: readonly string[];
          readonly forbiddenActions?: readonly string[];
          readonly forbiddenPermissions?: readonly string[];
        }
      >
    > = {
      'RT-P1': { platformOnly: true, noVault: true },
      'RT-P2': { noVault: true },
      'RT-01': { noVault: true, forbiddenPermissions: ['finance.discount.approve', 'finance.refund.approve', 'finance.adjustment.approve'] },
      'RT-02': { noVault: true, forbiddenPermissions: ['academic.grade.create', 'finance.discount.approve', 'finance.refund.approve', 'finance.adjustment.approve'] },
      'RT-03': { noVault: true, forbiddenModules: ['academic', 'finance'] },
      'RT-04': { noVault: true },
      'RT-05': { noVault: true },
      'RT-06': { noVault: true, forbiddenPermissions: ['academic.report_card.approve'] },
      'RT-07': { noVault: true, forbiddenPermissions: ['academic.grade.create', 'academic.grade.amend_published'] },
      'RT-08': { noVault: true },
      'RT-09': { noVault: true, forbiddenActions: ['publish', 'approve'] },
      'RT-10': { noVault: true, forbiddenPermissions: ['academic.grade.create', 'academic.grade.view', 'family.message.create'] },
      'RT-11': { forbiddenPermissions: ['wellbeing.health.view', 'wellbeing.health.edit'] },
      'RT-12': { noVault: true, forbiddenPermissions: ['wellbeing.health.view', 'wellbeing.safeguarding.view'] },
      'RT-13': { forbiddenModules: ['finance'] },
      'RT-14': { forbiddenModules: ['finance'], forbiddenPermissions: ['wellbeing.safeguarding.view', 'academic.grade.create'] },
      'RT-15': { noVault: true, forbiddenPermissions: ['academic.grade.create', 'academic.grade.edit'] },
      'RT-16': { noVault: true, forbiddenPermissions: ['finance.discount.approve', 'finance.refund.approve', 'finance.adjustment.approve'] },
      'RT-17': { noVault: true, forbiddenPermissions: ['finance.discount.create', 'finance.refund.create', 'finance.adjustment.create'] },
      'RT-18': { noVault: true, forbiddenPermissions: ['finance.refund.create', 'finance.refund.approve', 'finance.discount.create', 'finance.discount.approve'] },
      'RT-19': { noVault: true },
      'RT-20': { noVault: true },
      'RT-21': { noVault: true, forbiddenPermissions: ['tenancy.identity_document.view_full'] },
      'RT-22': { noVault: true, noWrites: true },
      'RT-23': { noVault: true, forbiddenPermissions: ['academic.grade.view', 'academic.grade.create'] },
      'RT-30': { forbiddenModules: ['authz', 'hub'] },
      'RT-31': { noVault: true },
      'RT-32': { noVault: true, forbiddenModules: ['academic', 'attendance', 'finance'] },
      'RT-33': { noVault: true, forbiddenModules: ['academic', 'attendance', 'wellbeing'] },
      'RT-O1': { noWrites: true },
    };

    for (const template of ROLE_TEMPLATES) {
      const spec = SPEC_INVARIANTS[template.id];
      for (const grant of template.grants) {
        const perm = permMap.get(grant.permission);
        expect(perm).toBeDefined();
        if (!perm || !spec) continue;
        if (spec.noVault) expect(perm.isVault, `${template.id} must not grant vault ${perm.id}`).toBe(false);
        if (spec.noWrites) expect(perm.isWrite, `${template.id} must not grant write ${perm.id}`).toBe(false);
        if (spec.platformOnly) expect(grant.scope, `${template.id} must be PLATFORM-only`).toBe('PLATFORM');
        if (spec.forbiddenModules) expect(spec.forbiddenModules).not.toContain(perm.module);
        if (spec.forbiddenActions) expect(spec.forbiddenActions).not.toContain(perm.action);
        if (spec.forbiddenPermissions) expect(spec.forbiddenPermissions).not.toContain(perm.id);
      }
    }

    expect(getRoleTemplate('RT-O1')?.isRestrictiveLayer).toBe(true);
    expect(getRoleTemplate('RT-O1')?.grants).toHaveLength(0);
    expect(getRoleTemplate('RT-22')?.grants.every((gr) => !permMap.get(gr.permission)?.isWrite)).toBe(true);
  });
});
