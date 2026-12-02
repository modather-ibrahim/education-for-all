import { describe, expect, it } from 'vitest';
import {
  evaluate,
  explain,
  simulateWhatIf,
  validateCustomRole,
  validateExplicitDeny,
} from '../src/index.js';
import type { AuthzRequest } from '../src/types.js';

const TENANT_A = 'tenant-a';
const TENANT_B = 'tenant-b';
const NOW = new Date('2026-12-01T12:00:00Z');
const FRESH_STEP_UP = new Date('2026-12-01T11:55:00Z');
const PAST = new Date('2026-11-01T00:00:00Z');
const EXPIRED = new Date('2026-11-30T23:59:59Z');
const FUTURE = new Date('2027-06-01T00:00:00Z');

const ALL_MODULES = [
  'tenancy',
  'authz',
  'academic',
  'wellbeing',
  'finance',
  'reports',
] as const;

function buildExplainRequest(overrides?: Partial<AuthzRequest>): AuthzRequest {
  const base: AuthzRequest = {
    subject: {
      userId: 'teacher-1',
      tenantId: TENANT_A,
      hasMfa: true,
      stepUpVerifiedAt: FRESH_STEP_UP,
      roleAssignments: [
        {
          id: 'ra-teacher',
          roleId: 'role-teacher',
          templateId: 'RT-08',
          scope: 'K',
          scopeTargetId: 'course-1',
          validFrom: PAST,
          validUntil: FUTURE,
        },
      ],
      relationships: [
        {
          kind: 'teaches',
          subjectId: 'teacher-1',
          targetId: 'course-1',
          tenantId: TENANT_A,
          validFrom: PAST,
          validUntil: FUTURE,
        },
      ],
    },
    resource: {
      type: 'academic.grade',
      id: 'grade-secret-id-999',
      tenantId: TENANT_A,
      scope: {
        tenantId: TENANT_A,
        campusId: 'campus-1',
        departmentId: 'dept-1',
        sectionId: 'section-1',
        courseId: 'course-1',
        studentId: 'student-1',
      },
      state: 'published',
      classification: 'C1',
      creatorId: 'other-user',
      studentId: 'student-1',
    },
    action: 'academic.grade.view',
    context: {
      tenantId: TENANT_A,
      now: NOW,
      enabledModules: [...ALL_MODULES],
      entitlements: [...ALL_MODULES],
      channel: 'web',
      stepUpWindowMinutes: 15,
    },
  };

  return {
    ...base,
    ...overrides,
  };
}

describe('FS-AZ-02..04: Explain ("Why?"), DEC-026, What-If Simulation & Policy Validators', () => {
  it('produces bilingual adminSummary (ar/en) with distinct languages and accurate reason', () => {
    const expiredReq = buildExplainRequest({
      subject: {
        userId: 'teacher-1',
        tenantId: TENANT_A,
        hasMfa: true,
        roleAssignments: [
          {
            id: 'ra-teacher',
            roleId: 'role-teacher',
            templateId: 'RT-08',
            scope: 'K',
            scopeTargetId: 'course-1',
            validFrom: PAST,
            validUntil: FUTURE,
          },
        ],
        relationships: [
          {
            kind: 'teaches',
            subjectId: 'teacher-1',
            targetId: 'course-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: EXPIRED,
          },
        ],
      },
    });

    const result = explain(expiredReq, true);
    expect(result.decision.allowed).toBe(false);
    expect(result.adminSummary.ar.trim().length).toBeGreaterThan(0);
    expect(result.adminSummary.en.trim().length).toBeGreaterThan(0);
    expect(result.adminSummary.ar).toMatch(/[\u0600-\u06FF]/);
    expect(result.adminSummary.en).toMatch(/[A-Za-z]/);
    expect(result.adminSummary.ar).not.toBe(result.adminSummary.en);
    expect(result.decision.steps.length).toBe(7);
  });

  it('redacts Vault details in explain() while keeping generic vault indicator in ar/en', () => {
    const sensitiveNote = 'CONFIDENTIAL_SAFEGUARDING_CASE_DETAIL_XYZ';
    const vaultReq = buildExplainRequest({
      action: 'wellbeing.safeguarding.view',
      resource: {
        type: 'wellbeing.safeguarding',
        id: 'case-1',
        tenantId: TENANT_A,
        scope: {
          tenantId: TENANT_A,
          campusId: 'campus-1',
          caseId: 'case-1',
          studentId: 'student-1',
        },
        isVault: true,
        classification: 'C3',
        data: { summary: sensitiveNote },
      },
      context: {
        tenantId: TENANT_A,
        now: NOW,
        enabledModules: [...ALL_MODULES],
        entitlements: [...ALL_MODULES],
        purpose: 'investigation',
      },
    });

    const result = explain(vaultReq, true);
    expect(result.decision.allowed).toBe(false);
    expect(result.vaultRedacted).toBe(true);
    expect(result.adminSummary.ar).toContain('خزنة');
    expect(result.adminSummary.en.toLowerCase()).toContain('vault');
    expect(result.adminSummary.ar).not.toContain(sensitiveNote);
    expect(result.adminSummary.en).not.toContain(sensitiveNote);
    expect(result.userMessage.ar).not.toContain(sensitiveNote);
    expect(result.userMessage.en).not.toContain(sensitiveNote);
  });

  it('returns safe userMessage (AZ-11) without revealing hidden resource existence or sensitive deny reasons', () => {
    const crossTenantReq = buildExplainRequest({
      resource: {
        ...buildExplainRequest().resource,
        id: 'secret-resource-404',
        tenantId: TENANT_B,
        scope: {
          tenantId: TENANT_B,
          campusId: 'campus-1',
          courseId: 'course-1',
        },
      },
    });
    const crossTenantExplain = explain(crossTenantReq, false);
    expect(crossTenantExplain.decision.allowed).toBe(false);
    expect(crossTenantExplain.decision.httpStatusHint).toBe(404);
    expect(crossTenantExplain.userMessage.ar.trim().length).toBeGreaterThan(0);
    expect(crossTenantExplain.userMessage.en.trim().length).toBeGreaterThan(0);
    expect(crossTenantExplain.userMessage.ar).toMatch(/[\u0600-\u06FF]/);
    expect(crossTenantExplain.userMessage.en).toMatch(/[A-Za-z]/);
    expect(crossTenantExplain.userMessage.en).not.toContain('secret-resource-404');
    expect(crossTenantExplain.userMessage.ar).not.toContain('secret-resource-404');

    const sensitiveDenyReq = buildExplainRequest({
      subject: {
        ...buildExplainRequest().subject,
        explicitDenies: [
          {
            id: 'deny-sensitive-1',
            tenantId: TENANT_A,
            targetType: 'user',
            targetId: 'teacher-1',
            patternType: 'permission',
            permission: 'academic.grade.view',
            scope: 'K',
            scopeTargetId: 'course-1',
            reasonCode: 'SAFEGUARDING_PENDING_REVIEW_99',
            isSensitiveReason: true,
            validFrom: PAST,
            validUntil: FUTURE,
          },
        ],
      },
    });
    const sensitiveExplain = explain(sensitiveDenyReq, false);
    expect(sensitiveExplain.decision.allowed).toBe(false);
    expect(sensitiveExplain.userMessage.en).not.toContain('SAFEGUARDING_PENDING_REVIEW_99');
    expect(sensitiveExplain.userMessage.ar).not.toContain('SAFEGUARDING_PENDING_REVIEW_99');
  });

  it('enforces DEC-026 Teacher View Only: RT-O1 all_writes deny over RT-08 allows view and denies create', () => {
    const teacherBase = buildExplainRequest();
    const viewOnlySubject = {
      ...teacherBase.subject,
      roleAssignments: [
        ...teacherBase.subject.roleAssignments,
        {
          id: 'ra-ro',
          roleId: 'role-ro',
          templateId: 'RT-O1' as const,
          scope: 'K' as const,
          scopeTargetId: 'course-1',
          validFrom: PAST,
          validUntil: FUTURE,
        },
      ],
      explicitDenies: [
        {
          id: 'deny-writes-rto1',
          tenantId: TENANT_A,
          targetType: 'user' as const,
          targetId: 'teacher-1',
          patternType: 'all_writes' as const,
          scope: 'K' as const,
          scopeTargetId: 'course-1',
          reasonCode: 'DEC026_TEACHER_VIEW_ONLY',
          validFrom: PAST,
          validUntil: FUTURE,
        },
      ],
    };

    const viewRes = evaluate({
      ...teacherBase,
      subject: viewOnlySubject,
      action: 'academic.grade.view',
    });
    expect(viewRes.allowed).toBe(true);

    const createReq: AuthzRequest = {
      ...teacherBase,
      subject: viewOnlySubject,
      resource: { ...teacherBase.resource, state: 'draft' },
      action: 'academic.grade.create',
    };
    const createRes = evaluate(createReq);
    expect(createRes.allowed).toBe(false);
    expect(createRes.matchedDeny?.reasonCode).toBe('DEC026_TEACHER_VIEW_ONLY');

    const createExplain = explain(createReq, true);
    expect(createExplain.decision.allowed).toBe(false);
    expect(createExplain.adminSummary.en).toContain('DEC026_TEACHER_VIEW_ONLY');
  });

  it('simulateWhatIf() computes affectedUserCount, gained/lost, neverGrants, PA-02, ESC-1, and bilingual summary', () => {
    const result = simulateWhatIf({
      tenantId: TENANT_A,
      actorId: 'admin-1',
      actorPermissions: [
        'tenancy.student.view',
        'wellbeing.behaviour.view',
        'wellbeing.behaviour.edit_others',
      ],
      baseTemplateId: 'RT-08',
      proposedRoleName: 'Custom Teacher',
      currentPermissions: ['tenancy.student.view', 'academic.grade.create'],
      proposedPermissions: [
        'tenancy.student.view',
        'wellbeing.behaviour.edit_others',
        'wellbeing.health.view',
        'finance.discount.approve',
      ],
      scope: 'C',
      affectedUsers: [
        {
          userId: 'u-1',
          currentAssignments: [
            {
              id: 'ra-1',
              roleId: 'role-custom',
              scope: 'C',
              scopeTargetId: 'campus-1',
            },
          ],
        },
        {
          userId: 'u-2',
          currentAssignments: [
            {
              id: 'ra-2',
              roleId: 'role-custom',
              scope: 'C',
              scopeTargetId: 'campus-1',
            },
          ],
        },
        {
          userId: 'u-3',
          currentAssignments: [
            {
              id: 'ra-3',
              roleId: 'role-other',
              scope: 'C',
              scopeTargetId: 'campus-1',
            },
          ],
        },
      ],
    });

    expect(result.affectedUserCount).toBeGreaterThanOrEqual(2);
    expect(result.gained).toEqual(
      expect.arrayContaining([
        'wellbeing.behaviour.edit_others',
        'wellbeing.health.view',
        'finance.discount.approve',
      ]),
    );
    expect(result.lost).toEqual(expect.arrayContaining(['academic.grade.create']));
    expect(result.guaranteeViolations.length).toBeGreaterThan(0);
    expect(result.dependencyViolations.length).toBeGreaterThan(0);
    expect(result.escalationViolations.length).toBeGreaterThan(0);
    expect(result.requiresApproval).toBe(true);
    expect(result.summary.ar.trim().length).toBeGreaterThan(0);
    expect(result.summary.en.trim().length).toBeGreaterThan(0);
    expect(result.summary.ar).toMatch(/[\u0600-\u06FF]/);
    expect(result.summary.en).toMatch(/[A-Za-z]/);
  });

  it('validateExplicitDeny() enforces DI-11, ESC-2, and valid deny rules (FS-AZ-02)', () => {
    const validDeny = validateExplicitDeny({
      actorId: 'admin-1',
      actorPermissions: ['authz.deny.create', 'academic.grade.create'],
      targetUserId: 'teacher-1',
      targetIsLastAdmin: false,
      deny: {
        id: 'deny-1',
        tenantId: TENANT_A,
        targetType: 'user',
        targetId: 'teacher-1',
        patternType: 'permission',
        permission: 'academic.grade.create',
        scope: 'K',
        scopeTargetId: 'course-1',
        reasonCode: 'PROBATION_PERIOD',
        validFrom: PAST,
        validUntil: FUTURE,
      },
    });
    expect(validDeny.valid).toBe(true);
    expect(validDeny.violations).toHaveLength(0);

    const lastAdminDeny = validateExplicitDeny({
      actorId: 'admin-1',
      actorPermissions: ['authz.deny.create', 'tenancy.tenant.configure'],
      targetUserId: 'last-admin',
      targetIsLastAdmin: true,
      deny: {
        id: 'deny-last',
        tenantId: TENANT_A,
        targetType: 'user',
        targetId: 'last-admin',
        patternType: 'permission',
        permission: 'tenancy.tenant.configure',
        scope: 'T',
        scopeTargetId: TENANT_A,
        reasonCode: 'LOCKOUT',
        validFrom: PAST,
        validUntil: FUTURE,
      },
    });
    expect(lastAdminDeny.valid).toBe(false);
    expect(lastAdminDeny.violations.length).toBeGreaterThan(0);

    const selfDeny = validateExplicitDeny({
      actorId: 'admin-1',
      actorPermissions: ['authz.deny.create', 'academic.grade.create'],
      targetUserId: 'admin-1',
      deny: {
        id: 'deny-self',
        tenantId: TENANT_A,
        targetType: 'user',
        targetId: 'admin-1',
        patternType: 'permission',
        permission: 'academic.grade.create',
        scope: 'C',
        scopeTargetId: 'campus-1',
        reasonCode: 'EVADE_DUTY',
        validFrom: PAST,
        validUntil: FUTURE,
      },
    });
    expect(selfDeny.valid).toBe(false);
  });

  it('validateCustomRole() enforces ESC-1, template neverGrants, PA-02 dependencies, and ESC-3 approval (FS-AZ-04)', () => {
    const validRole = validateCustomRole({
      actorId: 'admin-1',
      actorPermissions: ['tenancy.student.view', 'tenancy.student.list'],
      baseTemplateId: 'RT-02',
      permissions: ['tenancy.student.view', 'tenancy.student.list'],
    });
    expect(validRole.valid).toBe(true);
    expect(validRole.violations).toHaveLength(0);

    const escalatedRole = validateCustomRole({
      actorId: 'admin-1',
      actorPermissions: ['tenancy.student.view'],
      baseTemplateId: 'RT-02',
      permissions: ['tenancy.student.view', 'finance.refund.approve'],
    });
    expect(escalatedRole.valid).toBe(false);
    expect(escalatedRole.violations.length).toBeGreaterThan(0);

    const missingDependencyRole = validateCustomRole({
      actorId: 'admin-1',
      actorPermissions: ['wellbeing.behaviour.edit_others'],
      baseTemplateId: 'RT-04',
      permissions: ['wellbeing.behaviour.edit_others'],
    });
    expect(missingDependencyRole.valid).toBe(false);
    expect(missingDependencyRole.violations.length).toBeGreaterThan(0);

    const vaultViolationRole = validateCustomRole({
      actorId: 'super-admin',
      actorPermissions: ['tenancy.student.view', 'wellbeing.health.view'],
      baseTemplateId: 'RT-02',
      permissions: ['tenancy.student.view', 'wellbeing.health.view'],
    });
    expect(vaultViolationRole.valid).toBe(false);
    expect(vaultViolationRole.requiresSecondApproval).toBe(true);
  });
});
