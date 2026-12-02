import { describe, expect, it } from 'vitest';
import {
  evaluate,
  explain,
  isKnownPermission,
  validateCustomRole,
  validateExplicitDeny,
} from '../src/index.js';
import type {
  AuthzChannel,
  AuthzRequest,
  RoleTemplateId,
  ScopeCode,
} from '../src/types.js';

const TENANT_A = 'tenant-a';
const TENANT_B = 'tenant-b';
const NOW = new Date('2026-12-01T12:00:00Z');
const FRESH_STEP_UP = new Date('2026-12-01T11:55:00Z');
const STALE_STEP_UP = new Date('2026-12-01T11:30:00Z');
const PAST = new Date('2026-11-01T00:00:00Z');
const EXPIRED = new Date('2026-11-30T23:59:59Z');
const FUTURE = new Date('2027-06-01T00:00:00Z');

const ALL_MODULES = [
  'tenancy',
  'iam',
  'authz',
  'config',
  'trust',
  'notify',
  'reports',
  'calendar',
  'workflow',
  'academic',
  'attendance',
  'family',
  'admissions',
  'wellbeing',
  'finance',
  'govx',
  'inspection',
  'transport',
  'ai',
  'hub',
] as const;

function makeBaseRequest(overrides?: {
  userId?: string;
  tenantId?: string;
  templateId?: RoleTemplateId;
  scope?: ScopeCode;
  scopeTargetId?: string;
  action?: string;
  resourceTenantId?: string;
  resourceType?: string;
  channel?: AuthzChannel;
}): AuthzRequest {
  const tenantId = overrides?.tenantId ?? TENANT_A;
  const userId = overrides?.userId ?? 'user-1';
  const scope = overrides?.scope ?? 'C';
  const scopeTargetId = overrides?.scopeTargetId ?? 'campus-1';
  const templateId = overrides?.templateId ?? 'RT-02';

  return {
    subject: {
      userId,
      tenantId,
      hasMfa: true,
      stepUpVerifiedAt: FRESH_STEP_UP,
      assuranceLevel: 2,
      roleAssignments: [
        {
          id: 'ra-1',
          roleId: 'role-1',
          templateId,
          scope,
          scopeTargetId,
          validFrom: PAST,
          validUntil: FUTURE,
        },
      ],
      relationships: [],
    },
    resource: {
      type: overrides?.resourceType ?? 'tenancy.student',
      id: 'res-1',
      tenantId: overrides?.resourceTenantId ?? tenantId,
      scope: {
        tenantId: overrides?.resourceTenantId ?? tenantId,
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
      },
      state: 'published',
      classification: 'C1',
      ownerId: 'other-owner',
      creatorId: 'other-creator',
      studentId: 'student-1',
      studentAge: 14,
      majorityAge: 18,
    },
    action: overrides?.action ?? 'tenancy.student.view',
    context: {
      tenantId,
      now: NOW,
      enabledModules: [...ALL_MODULES],
      entitlements: [...ALL_MODULES],
      channel: overrides?.channel ?? 'web',
      stepUpWindowMinutes: 15,
      requiredGuardianAssurance: 1,
      majorityAllowsGuardianEducation: true,
      studentMinMessagingAge: 13,
      supportGrantMaxHours: 72,
    },
  };
}

describe('T100 §17.2 Named Security & Authorization Scenarios (AZT-01..45)', () => {
  it('AZT-01: Cross-tenant read denied across web/api/export/search/ai/notification channels', () => {
    const channels: readonly AuthzChannel[] = [
      'web',
      'api',
      'export',
      'search',
      'ai',
      'notification',
    ];

    for (const channel of channels) {
      const req = makeBaseRequest({
        tenantId: TENANT_A,
        resourceTenantId: TENANT_B,
        channel,
      });
      const res = evaluate(req);
      expect(res.allowed).toBe(false);
      expect(res.httpStatusHint).toBe(404);
    }
  });

  it('AZT-02: Cross-tenant ID guessing returns httpStatusHint 404 (non-disclosure)', () => {
    const req = makeBaseRequest({
      tenantId: TENANT_A,
      resourceTenantId: TENANT_B,
      action: 'academic.grade.view',
      templateId: 'RT-04',
    });
    const res = evaluate(req);
    expect(res.allowed).toBe(false);
    expect(res.httpStatusHint).toBe(404);
  });

  it('AZT-03: Missing or mismatched tenant context rejected fail-closed', () => {
    const base = makeBaseRequest();
    const missingContextTenant: AuthzRequest = {
      ...base,
      context: { ...base.context, tenantId: '' },
    };
    const mismatchedContextTenant: AuthzRequest = {
      ...base,
      context: { ...base.context, tenantId: TENANT_B },
    };
    const missingResourceTenant: AuthzRequest = {
      ...base,
      resource: { ...base.resource, tenantId: '' },
    };

    expect(evaluate(missingContextTenant).allowed).toBe(false);
    expect(evaluate(mismatchedContextTenant).allowed).toBe(false);
    expect(evaluate(missingResourceTenant).allowed).toBe(false);
  });

  it('AZT-04: Unlinked guardian (RT-30 without guardian_of tuple) denied', () => {
    const req = makeBaseRequest({
      templateId: 'RT-30',
      scope: 'G',
      scopeTargetId: 'student-1',
      action: 'academic.grade.view',
    });
    const res = evaluate(req);
    expect(res.allowed).toBe(false);
    expect(res.httpStatusHint).toBe(403);
  });

  it('AZT-05: Revoked guardian_of relationship denied immediately', () => {
    const base = makeBaseRequest({
      templateId: 'RT-30',
      scope: 'G',
      scopeTargetId: 'student-1',
      action: 'academic.grade.view',
    });
    const req: AuthzRequest = {
      ...base,
      subject: {
        ...base.subject,
        relationships: [
          {
            kind: 'guardian_of',
            subjectId: base.subject.userId,
            targetId: 'student-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: FUTURE,
            revoked: true,
            rights: ['academic_view'],
          },
        ],
      },
    };
    const res = evaluate(req);
    expect(res.allowed).toBe(false);
  });

  it('AZT-06: Guardian with custodyRestricted hides other guardian contact (FR-03) and denies pickup', () => {
    const base = makeBaseRequest({
      templateId: 'RT-30',
      scope: 'G',
      scopeTargetId: 'student-1',
      action: 'tenancy.student.view',
    });
    const restrictedSubject = {
      ...base.subject,
      relationships: [
        {
          kind: 'guardian_of' as const,
          subjectId: base.subject.userId,
          targetId: 'student-1',
          tenantId: TENANT_A,
          validFrom: PAST,
          validUntil: FUTURE,
          revoked: false,
          rights: ['academic_view' as const, 'pickup' as const],
          custodyRestricted: true,
        },
      ],
    };

    const viewRes = evaluate({ ...base, subject: restrictedSubject });
    expect(viewRes.allowed).toBe(true);
    expect(viewRes.fieldMask.appliedRestrictions).toContain('FR-03');
    expect(viewRes.fieldMask.hiddenFields.length).toBeGreaterThan(0);

    const pickupRes = evaluate({
      ...base,
      subject: restrictedSubject,
      action: 'transport.pickup.approve',
    });
    expect(pickupRes.allowed).toBe(false);
  });

  it('AZT-07: Guardian in two schools only accesses own tenant child (AZ-02)', () => {
    const base = makeBaseRequest({
      templateId: 'RT-30',
      scope: 'G',
      scopeTargetId: 'student-a',
      action: 'academic.grade.view',
    });
    const guardianSubject = {
      ...base.subject,
      relationships: [
        {
          kind: 'guardian_of' as const,
          subjectId: base.subject.userId,
          targetId: 'student-a',
          tenantId: TENANT_A,
          validFrom: PAST,
          validUntil: FUTURE,
          rights: ['academic_view' as const],
        },
        {
          kind: 'guardian_of' as const,
          subjectId: base.subject.userId,
          targetId: 'student-b',
          tenantId: TENANT_B,
          validFrom: PAST,
          validUntil: FUTURE,
          rights: ['academic_view' as const],
        },
      ],
    };

    const ownChildReq: AuthzRequest = {
      ...base,
      subject: guardianSubject,
      resource: {
        ...base.resource,
        studentId: 'student-a',
        scope: { ...base.resource.scope, studentId: 'student-a' },
      },
    };
    const otherSchoolChildReq: AuthzRequest = {
      ...base,
      subject: guardianSubject,
      resource: {
        ...base.resource,
        tenantId: TENANT_B,
        studentId: 'student-b',
        scope: { ...base.resource.scope, tenantId: TENANT_B, studentId: 'student-b' },
      },
    };

    expect(evaluate(ownChildReq).allowed).toBe(true);
    const otherRes = evaluate(otherSchoolChildReq);
    expect(otherRes.allowed).toBe(false);
    expect(otherRes.httpStatusHint).toBe(404);
  });

  it('AZT-08: Guardian below required GAL denied consent/approval', () => {
    const base = makeBaseRequest({
      templateId: 'RT-30',
      scope: 'G',
      scopeTargetId: 'student-1',
      action: 'trust.consent.create',
    });
    const req: AuthzRequest = {
      ...base,
      subject: {
        ...base.subject,
        assuranceLevel: 1,
        relationships: [
          {
            kind: 'guardian_of',
            subjectId: base.subject.userId,
            targetId: 'student-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: FUTURE,
            rights: ['academic_view'],
          },
        ],
      },
      context: {
        ...base.context,
        requiredGuardianAssurance: 2,
      },
    };
    expect(evaluate(req).allowed).toBe(false);

    const verifiedReq: AuthzRequest = {
      ...req,
      subject: { ...req.subject, assuranceLevel: 2 },
    };
    expect(evaluate(verifiedReq).allowed).toBe(true);
  });

  it('AZT-09: Course staffing change: expired teaches loses academic.grade.create; active teaches succeeds', () => {
    const base = makeBaseRequest({
      templateId: 'RT-08',
      scope: 'K',
      scopeTargetId: 'course-1',
      action: 'academic.grade.create',
    });
    const expiredReq: AuthzRequest = {
      ...base,
      resource: { ...base.resource, state: 'draft' },
      subject: {
        ...base.subject,
        relationships: [
          {
            kind: 'teaches',
            subjectId: base.subject.userId,
            targetId: 'course-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: EXPIRED,
          },
        ],
      },
    };
    expect(evaluate(expiredReq).allowed).toBe(false);

    const activeReq: AuthzRequest = {
      ...expiredReq,
      subject: {
        ...expiredReq.subject,
        relationships: [
          {
            kind: 'teaches',
            subjectId: base.subject.userId,
            targetId: 'course-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: FUTURE,
          },
        ],
      },
    };
    expect(evaluate(activeReq).allowed).toBe(true);
  });

  it('AZT-10: Substitute teacher (RT-10, substitutes) outside session window denied', () => {
    const base = makeBaseRequest({
      templateId: 'RT-10',
      scope: 'Q',
      scopeTargetId: 'session-1',
      action: 'attendance.register.create',
    });
    const outsideWindowReq: AuthzRequest = {
      ...base,
      resource: { ...base.resource, state: 'draft' },
      subject: {
        ...base.subject,
        relationships: [
          {
            kind: 'substitutes',
            subjectId: base.subject.userId,
            targetId: 'session-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: EXPIRED,
          },
        ],
      },
    };
    expect(evaluate(outsideWindowReq).allowed).toBe(false);

    const insideWindowReq: AuthzRequest = {
      ...outsideWindowReq,
      subject: {
        ...outsideWindowReq.subject,
        relationships: [
          {
            kind: 'substitutes',
            subjectId: base.subject.userId,
            targetId: 'session-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: FUTURE,
          },
        ],
      },
    };
    expect(evaluate(insideWindowReq).allowed).toBe(true);
  });

  it('AZT-11: Teacher (RT-08) reading grades of another teacher course denied', () => {
    const base = makeBaseRequest({
      templateId: 'RT-08',
      scope: 'K',
      scopeTargetId: 'course-1',
      action: 'academic.grade.view',
    });
    const req: AuthzRequest = {
      ...base,
      subject: {
        ...base.subject,
        relationships: [
          {
            kind: 'teaches',
            subjectId: base.subject.userId,
            targetId: 'course-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: FUTURE,
          },
        ],
      },
      resource: {
        ...base.resource,
        scope: { ...base.resource.scope, courseId: 'course-2' },
      },
    };
    expect(evaluate(req).allowed).toBe(false);
  });

  it('AZT-12: Explicit deny inside role assignment scope overrides grant (AC-005)', () => {
    const base = makeBaseRequest({
      templateId: 'RT-02',
      scope: 'C',
      scopeTargetId: 'campus-1',
      action: 'tenancy.student.view',
    });
    const req: AuthzRequest = {
      ...base,
      subject: {
        ...base.subject,
        explicitDenies: [
          {
            id: 'deny-1',
            tenantId: TENANT_A,
            targetType: 'user',
            targetId: base.subject.userId,
            patternType: 'permission',
            permission: 'tenancy.student.view',
            scope: 'C',
            scopeTargetId: 'campus-1',
            reasonCode: 'TEMP_RESTRICTION',
            validFrom: PAST,
            validUntil: FUTURE,
          },
        ],
      },
    };
    const res = evaluate(req);
    expect(res.allowed).toBe(false);
    expect(res.matchedDeny?.id).toBe('deny-1');
  });

  it('AZT-13: Explicit deny outside target resource scope has no effect (AC-005)', () => {
    const base = makeBaseRequest({
      templateId: 'RT-02',
      scope: 'C',
      scopeTargetId: 'campus-1',
      action: 'tenancy.student.view',
    });
    const req: AuthzRequest = {
      ...base,
      subject: {
        ...base.subject,
        explicitDenies: [
          {
            id: 'deny-other-campus',
            tenantId: TENANT_A,
            targetType: 'user',
            targetId: base.subject.userId,
            patternType: 'permission',
            permission: 'tenancy.student.view',
            scope: 'C',
            scopeTargetId: 'campus-2',
            reasonCode: 'OTHER_CAMPUS_RESTRICTION',
            validFrom: PAST,
            validUntil: FUTURE,
          },
        ],
      },
    };
    expect(evaluate(req).allowed).toBe(true);
  });

  it('AZT-14: User with two role assignments (C1 and C2) and explicit deny on C1 still works in C2 (RBAC-09)', () => {
    const base = makeBaseRequest({
      templateId: 'RT-02',
      scope: 'C',
      scopeTargetId: 'campus-1',
      action: 'tenancy.student.view',
    });
    const dualSubject = {
      ...base.subject,
      roleAssignments: [
        {
          id: 'ra-c1',
          roleId: 'role-c1',
          templateId: 'RT-02' as const,
          scope: 'C' as const,
          scopeTargetId: 'campus-1',
          validFrom: PAST,
          validUntil: FUTURE,
        },
        {
          id: 'ra-c2',
          roleId: 'role-c2',
          templateId: 'RT-02' as const,
          scope: 'C' as const,
          scopeTargetId: 'campus-2',
          validFrom: PAST,
          validUntil: FUTURE,
        },
      ],
      explicitDenies: [
        {
          id: 'deny-c1',
          tenantId: TENANT_A,
          targetType: 'user' as const,
          targetId: base.subject.userId,
          patternType: 'permission' as const,
          permission: 'tenancy.student.view',
          scope: 'C' as const,
          scopeTargetId: 'campus-1',
          reasonCode: 'CAMPUS1_BLOCK',
          validFrom: PAST,
          validUntil: FUTURE,
        },
      ],
    };

    const c1Req: AuthzRequest = {
      ...base,
      subject: dualSubject,
      resource: { ...base.resource, scope: { ...base.resource.scope, campusId: 'campus-1' } },
    };
    const c2Req: AuthzRequest = {
      ...base,
      subject: dualSubject,
      resource: { ...base.resource, scope: { ...base.resource.scope, campusId: 'campus-2' } },
    };

    expect(evaluate(c1Req).allowed).toBe(false);
    expect(evaluate(c2Req).allowed).toBe(true);
  });

  it('AZT-15: Expired RoleAssignment (validUntil < now) denied', () => {
    const base = makeBaseRequest({ templateId: 'RT-02', action: 'tenancy.student.view' });
    const req: AuthzRequest = {
      ...base,
      subject: {
        ...base.subject,
        roleAssignments: [
          {
            ...base.subject.roleAssignments[0]!,
            validUntil: EXPIRED,
          },
        ],
      },
    };
    expect(evaluate(req).allowed).toBe(false);
  });

  it('AZT-16: Broad admin role (RT-01/RT-02/RT-04) cannot read wellbeing.health.view (Vault excluded)', () => {
    for (const templateId of ['RT-01', 'RT-02', 'RT-04'] as const) {
      const req = makeBaseRequest({
        templateId,
        scope: templateId === 'RT-01' ? 'T' : 'C',
        scopeTargetId: templateId === 'RT-01' ? TENANT_A : 'campus-1',
        action: 'wellbeing.health.view',
      });
      const vaultReq: AuthzRequest = {
        ...req,
        resource: { ...req.resource, isVault: true, classification: 'C3' },
        context: { ...req.context, purpose: 'admin_audit' },
      };
      const res = evaluate(vaultReq);
      expect(res.allowed).toBe(false);
      expect(res.rowFilter.excludeVault).toBe(true);
    }
  });

  it('AZT-17: Clinic nurse (RT-14 with cares_for) denied Vault read without purpose or fresh stepUp, allowed and audited with both', () => {
    const base = makeBaseRequest({
      templateId: 'RT-14',
      scope: 'C',
      scopeTargetId: 'campus-1',
      action: 'wellbeing.health.view',
    });
    const nurseBase: AuthzRequest = {
      ...base,
      subject: {
        ...base.subject,
        relationships: [
          {
            kind: 'cares_for',
            subjectId: base.subject.userId,
            targetId: 'campus-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: FUTURE,
          },
        ],
      },
      resource: { ...base.resource, isVault: true, classification: 'C3' },
    };

    const noPurposeRes = evaluate({
      ...nurseBase,
      context: { ...nurseBase.context, purpose: undefined },
    });
    expect(noPurposeRes.allowed).toBe(false);

    const staleStepUpRes = evaluate({
      ...nurseBase,
      subject: { ...nurseBase.subject, stepUpVerifiedAt: STALE_STEP_UP },
      context: { ...nurseBase.context, purpose: 'clinical_visit' },
    });
    expect(staleStepUpRes.allowed).toBe(false);

    const validRes = evaluate({
      ...nurseBase,
      subject: { ...nurseBase.subject, stepUpVerifiedAt: FRESH_STEP_UP },
      context: { ...nurseBase.context, purpose: 'clinical_visit' },
    });
    expect(validRes.allowed).toBe(true);
    expect(validRes.obligations.auditDecision).toBe(true);
  });

  it('AZT-18: Emergency access grant allows short-lived wellbeing.health.emergency_access with securityAlert and auditDecision', () => {
    const base = makeBaseRequest({
      templateId: 'RT-04',
      scope: 'C',
      scopeTargetId: 'campus-1',
      action: 'wellbeing.health.emergency_access',
    });
    const req: AuthzRequest = {
      ...base,
      subject: {
        ...base.subject,
        emergencyGrants: [
          {
            id: 'emg-1',
            tenantId: TENANT_A,
            studentId: 'student-1',
            reason: 'ANAPHYLAXIS',
            validUntil: new Date(NOW.getTime() + 30 * 60_000),
          },
        ],
      },
      resource: { ...base.resource, isVault: true, classification: 'C3', studentId: 'student-1' },
      context: { ...base.context, purpose: 'emergency_medical' },
    };
    const res = evaluate(req);
    expect(res.allowed).toBe(true);
    expect(res.obligations.securityAlert).toBe(true);
    expect(res.obligations.auditDecision).toBe(true);
  });

  it('AZT-19: Field restrictions FR-01..12 enforced across all 6 output channels', () => {
    const channels: readonly AuthzChannel[] = [
      'web',
      'api',
      'export',
      'search',
      'notification',
      'ai',
    ];

    const teacherBase = makeBaseRequest({
      templateId: 'RT-08',
      scope: 'K',
      scopeTargetId: 'course-1',
      action: 'tenancy.student.view',
    });
    const teacherWithCourse: AuthzRequest = {
      ...teacherBase,
      subject: {
        ...teacherBase.subject,
        relationships: [
          {
            kind: 'teaches',
            subjectId: teacherBase.subject.userId,
            targetId: 'course-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: FUTURE,
          },
        ],
      },
    };

    for (const channel of channels) {
      const res = evaluate({
        ...teacherWithCourse,
        context: { ...teacherWithCourse.context, channel },
      });
      expect(res.fieldMask.appliedRestrictions).toEqual(
        expect.arrayContaining(['FR-01', 'FR-02', 'FR-04', 'FR-08', 'FR-10']),
      );
      expect(res.fieldMask.hiddenFields.length).toBeGreaterThan(0);
    }

    const guardianGradeBase = makeBaseRequest({
      templateId: 'RT-30',
      scope: 'G',
      scopeTargetId: 'student-1',
      action: 'academic.grade.view',
    });
    const guardianWithRel: AuthzRequest = {
      ...guardianGradeBase,
      subject: {
        ...guardianGradeBase.subject,
        relationships: [
          {
            kind: 'guardian_of',
            subjectId: guardianGradeBase.subject.userId,
            targetId: 'student-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: FUTURE,
            rights: ['academic_view'],
            custodyRestricted: true,
          },
        ],
      },
    };

    for (const channel of channels) {
      const gradeRes = evaluate({
        ...guardianWithRel,
        context: { ...guardianWithRel.context, channel },
      });
      expect(gradeRes.fieldMask.appliedRestrictions).toContain('FR-06');

      const behaviourRes = evaluate({
        ...guardianWithRel,
        action: 'wellbeing.behaviour.view',
        context: { ...guardianWithRel.context, channel },
      });
      expect(behaviourRes.fieldMask.appliedRestrictions).toContain('FR-07');
    }

    const studentRes = evaluate(
      makeBaseRequest({
        userId: 'student-1',
        templateId: 'RT-31',
        scope: 'O',
        scopeTargetId: 'student-1',
        action: 'tenancy.student.view',
      }),
    );
    expect(studentRes.fieldMask.appliedRestrictions).toContain('FR-09');

    const safeguardingRes = evaluate({
      ...makeBaseRequest({
        templateId: 'RT-11',
        scope: 'N',
        scopeTargetId: 'case-1',
        action: 'wellbeing.safeguarding.view',
      }),
      subject: {
        ...makeBaseRequest({ templateId: 'RT-11', scope: 'N', scopeTargetId: 'case-1' }).subject,
        relationships: [
          {
            kind: 'case_team',
            subjectId: 'user-1',
            targetId: 'case-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: FUTURE,
          },
        ],
      },
      resource: {
        ...makeBaseRequest().resource,
        isVault: true,
        classification: 'C3',
      },
      context: {
        ...makeBaseRequest().context,
        purpose: 'case_review',
      },
    });
    expect(safeguardingRes.fieldMask.appliedRestrictions).toContain('FR-12');
  });

  it('AZT-20: Export carries the same field mask restrictions as view plus exportWatermark true', () => {
    const viewReq = makeBaseRequest({
      templateId: 'RT-02',
      scope: 'C',
      scopeTargetId: 'campus-1',
      action: 'tenancy.student.view',
      channel: 'web',
    });
    const exportReq = makeBaseRequest({
      templateId: 'RT-02',
      scope: 'C',
      scopeTargetId: 'campus-1',
      action: 'tenancy.student.export',
      channel: 'export',
    });

    const viewRes = evaluate(viewReq);
    const exportRes = evaluate(exportReq);
    expect(exportRes.allowed).toBe(true);
    expect(exportRes.fieldMask.hiddenFields).toEqual(viewRes.fieldMask.hiddenFields);
    expect(exportRes.fieldMask.maskedFields).toEqual(viewRes.fieldMask.maskedFields);
    expect(exportRes.obligations.exportWatermark).toBe(true);
  });

  it('AZT-21: Search channel enforces rowFilter and excludes hidden fields (AZ-06)', () => {
    const req = makeBaseRequest({
      templateId: 'RT-02',
      scope: 'C',
      scopeTargetId: 'campus-1',
      action: 'tenancy.student.list',
      channel: 'search',
    });
    const res = evaluate(req);
    expect(res.allowed).toBe(true);
    expect(res.rowFilter.tenantId).toBe(TENANT_A);
    expect(res.rowFilter.excludeVault).toBe(true);
    expect(res.rowFilter.scopes).toContainEqual({ scope: 'C', targetId: 'campus-1' });
    expect(res.fieldMask.hiddenFields.length).toBeGreaterThan(0);
  });

  it('AZT-22: Notification/queued operation for user whose role or relationship was revoked is denied at send time', () => {
    const base = makeBaseRequest({
      templateId: 'RT-30',
      scope: 'G',
      scopeTargetId: 'student-1',
      action: 'academic.grade.view',
      channel: 'notification',
    });
    const revokedRelReq: AuthzRequest = {
      ...base,
      subject: {
        ...base.subject,
        relationships: [
          {
            kind: 'guardian_of',
            subjectId: base.subject.userId,
            targetId: 'student-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: FUTURE,
            revoked: true,
            rights: ['academic_view'],
          },
        ],
      },
    };
    expect(evaluate(revokedRelReq).allowed).toBe(false);

    const suspendedRoleReq = makeBaseRequest({
      templateId: 'RT-02',
      action: 'tenancy.student.view',
      channel: 'notification',
    });
    const suspendedRes = evaluate({
      ...suspendedRoleReq,
      subject: {
        ...suspendedRoleReq.subject,
        roleAssignments: [{ ...suspendedRoleReq.subject.roleAssignments[0]!, suspended: true }],
      },
    });
    expect(suspendedRes.allowed).toBe(false);
  });

  it('AZT-23: File URL expired or lacking prior decision denied', () => {
    const base = makeBaseRequest({
      templateId: 'RT-02',
      action: 'tenancy.student.view',
    });
    const expiredFileReq: AuthzRequest = {
      ...base,
      resource: {
        ...base.resource,
        fileUrlExpiresAt: EXPIRED,
        fileUrlHasDecision: true,
      },
    };
    const noDecisionFileReq: AuthzRequest = {
      ...base,
      resource: {
        ...base.resource,
        fileUrlExpiresAt: FUTURE,
        fileUrlHasDecision: false,
      },
    };

    expect(evaluate(expiredFileReq).allowed).toBe(false);
    expect(evaluate(noDecisionFileReq).allowed).toBe(false);
  });

  it('AZT-24: Unpublished grade (state draft) hidden from student (RT-31) and guardian (RT-30)', () => {
    const studentDraftReq = makeBaseRequest({
      userId: 'student-1',
      templateId: 'RT-31',
      scope: 'O',
      scopeTargetId: 'student-1',
      action: 'academic.grade.view',
    });
    expect(
      evaluate({
        ...studentDraftReq,
        resource: { ...studentDraftReq.resource, state: 'draft', ownerId: 'student-1' },
      }).allowed,
    ).toBe(false);
    expect(
      evaluate({
        ...studentDraftReq,
        resource: { ...studentDraftReq.resource, state: 'published', ownerId: 'student-1' },
      }).allowed,
    ).toBe(true);

    const guardianBase = makeBaseRequest({
      templateId: 'RT-30',
      scope: 'G',
      scopeTargetId: 'student-1',
      action: 'academic.grade.view',
    });
    const guardianDraftReq: AuthzRequest = {
      ...guardianBase,
      subject: {
        ...guardianBase.subject,
        relationships: [
          {
            kind: 'guardian_of',
            subjectId: guardianBase.subject.userId,
            targetId: 'student-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: FUTURE,
            rights: ['academic_view'],
          },
        ],
      },
      resource: { ...guardianBase.resource, state: 'draft' },
    };
    expect(evaluate(guardianDraftReq).allowed).toBe(false);
  });

  it('AZT-25: Report card with holdActive true (DEC-026) denied content access while exposing hold reason code', () => {
    const base = makeBaseRequest({
      templateId: 'RT-30',
      scope: 'G',
      scopeTargetId: 'student-1',
      action: 'academic.report_card.view',
    });
    const req: AuthzRequest = {
      ...base,
      subject: {
        ...base.subject,
        relationships: [
          {
            kind: 'guardian_of',
            subjectId: base.subject.userId,
            targetId: 'student-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: FUTURE,
            rights: ['academic_view'],
          },
        ],
      },
      resource: {
        ...base.resource,
        type: 'academic.report_card',
        state: 'published',
        holdActive: true,
        holdReasonCode: 'FEE_ARREARS',
      },
    };
    const res = evaluate(req);
    expect(res.allowed).toBe(false);
    const combined = `${res.primaryReasonCode} ${res.reasons.join(' ')} ${JSON.stringify(res.fieldMask.derivedFields)}`;
    expect(combined).toContain('FEE_ARREARS');
  });

  it('AZT-26: SOD-1/SOD-3 prevents creator from approving own excuse (attendance.excuse.approve)', () => {
    const base = makeBaseRequest({
      userId: 'staff-1',
      templateId: 'RT-02',
      scope: 'C',
      scopeTargetId: 'campus-1',
      action: 'attendance.excuse.approve',
    });
    const req: AuthzRequest = {
      ...base,
      resource: {
        ...base.resource,
        state: 'draft',
        creatorId: 'staff-1',
      },
    };
    expect(evaluate(req).allowed).toBe(false);
  });

  it('AZT-27: SOD-3 prevents staff from approving discount for own child', () => {
    const base = makeBaseRequest({
      userId: 'approver-1',
      templateId: 'RT-17',
      scope: 'C',
      scopeTargetId: 'campus-1',
      action: 'finance.discount.approve',
    });
    const req: AuthzRequest = {
      ...base,
      resource: {
        ...base.resource,
        state: 'draft',
        studentId: 'student-own-child',
      },
      context: {
        ...base.context,
        conflictingStudentId: 'student-own-child',
      },
    };
    expect(evaluate(req).allowed).toBe(false);
  });

  it('AZT-28: validateCustomRole / ESC-1 rejects granting permission the actor does not hold', () => {
    const result = validateCustomRole({
      actorId: 'admin-1',
      actorPermissions: ['tenancy.student.view', 'tenancy.student.list'],
      baseTemplateId: 'RT-02',
      permissions: ['tenancy.student.view', 'finance.discount.approve'],
    });
    expect(result.valid).toBe(false);
    expect(result.violations.length).toBeGreaterThan(0);
  });

  it('AZT-29: ESC-2 / self-modification denies modifying own role assignment/deny/account suspension', () => {
    for (const action of ['authz.assignment.assign', 'authz.deny.create', 'iam.account.suspend']) {
      const base = makeBaseRequest({
        userId: 'admin-1',
        templateId: 'RT-02',
        scope: 'C',
        scopeTargetId: 'campus-1',
        action,
      });
      const req: AuthzRequest = {
        ...base,
        context: {
          ...base.context,
          targetUserId: 'admin-1',
          requestedSelfAction: true,
        },
      };
      expect(evaluate(req).allowed).toBe(false);
    }
  });

  it('AZT-30: DI-11 rejects explicit deny targeting the last admin', () => {
    const base = makeBaseRequest({
      templateId: 'RT-02',
      action: 'authz.deny.create',
    });
    const evalRes = evaluate({
      ...base,
      context: {
        ...base.context,
        targetUserId: 'last-admin-user',
        targetUserIsLastAdmin: true,
      },
    });
    expect(evalRes.allowed).toBe(false);

    const validationRes = validateExplicitDeny({
      actorId: 'admin-1',
      actorPermissions: ['authz.deny.create', 'tenancy.student.view'],
      targetUserId: 'last-admin-user',
      targetIsLastAdmin: true,
      deny: {
        id: 'deny-last-admin',
        tenantId: TENANT_A,
        targetType: 'user',
        targetId: 'last-admin-user',
        patternType: 'permission',
        permission: 'tenancy.student.view',
        scope: 'T',
        scopeTargetId: TENANT_A,
        reasonCode: 'ADMIN_LOCK',
        validFrom: PAST,
        validUntil: FUTURE,
      },
    });
    expect(validationRes.valid).toBe(false);
    expect(validationRes.violations.length).toBeGreaterThan(0);
  });

  it('AZT-31: Delegation exceeding delegator permissions or marked isReDelegation is denied', () => {
    const base = makeBaseRequest({
      userId: 'delegate-1',
      templateId: 'RT-08',
      scope: 'K',
      scopeTargetId: 'course-1',
      action: 'academic.grade.approve',
    });
    const baseWithoutRole: AuthzRequest = {
      ...base,
      subject: {
        ...base.subject,
        roleAssignments: [],
      },
    };

    const exceedingRes = evaluate({
      ...baseWithoutRole,
      subject: {
        ...baseWithoutRole.subject,
        delegations: [
          {
            id: 'del-1',
            delegatorId: 'principal-1',
            delegateId: 'delegate-1',
            permissions: ['academic.grade.view'],
            scope: 'C',
            scopeTargetId: 'campus-1',
            validFrom: PAST,
            validUntil: FUTURE,
            delegatorHasPermissions: false,
          },
        ],
      },
    });
    expect(exceedingRes.allowed).toBe(false);

    const reDelegationRes = evaluate({
      ...baseWithoutRole,
      action: 'academic.grade.view',
      subject: {
        ...baseWithoutRole.subject,
        delegations: [
          {
            id: 'del-2',
            delegatorId: 'delegate-0',
            delegateId: 'delegate-1',
            permissions: ['academic.grade.view'],
            scope: 'C',
            scopeTargetId: 'campus-1',
            validFrom: PAST,
            validUntil: FUTURE,
            delegatorHasPermissions: true,
            isReDelegation: true,
          },
        ],
      },
    });
    expect(reDelegationRes.allowed).toBe(false);
  });

  it('AZT-32: Support access (RT-P2) denied without approvedBySchoolAdmin or > 72h, allowed within window, never Vault', () => {
    const base = makeBaseRequest({
      templateId: 'RT-P2',
      scope: 'C',
      scopeTargetId: 'campus-1',
      action: 'tenancy.student.view',
    });

    const unapprovedRes = evaluate({
      ...base,
      subject: {
        ...base.subject,
        supportGrant: {
          id: 'sg-1',
          tenantId: TENANT_A,
          approvedBySchoolAdmin: false,
          modules: ['tenancy'],
          validUntil: new Date(NOW.getTime() + 12 * 3600_000),
        },
      },
    });
    expect(unapprovedRes.allowed).toBe(false);

    const over72hRes = evaluate({
      ...base,
      subject: {
        ...base.subject,
        supportGrant: {
          id: 'sg-2',
          tenantId: TENANT_A,
          approvedBySchoolAdmin: true,
          modules: ['tenancy'],
          validUntil: new Date(NOW.getTime() + 96 * 3600_000),
        },
      },
    });
    expect(over72hRes.allowed).toBe(false);

    const validGrant = {
      id: 'sg-3',
      tenantId: TENANT_A,
      approvedBySchoolAdmin: true,
      modules: ['tenancy', 'wellbeing'],
      validUntil: new Date(NOW.getTime() + 24 * 3600_000),
    };
    const validRes = evaluate({
      ...base,
      subject: { ...base.subject, supportGrant: validGrant },
    });
    expect(validRes.allowed).toBe(true);

    const vaultRes = evaluate({
      ...base,
      action: 'wellbeing.health.view',
      subject: { ...base.subject, supportGrant: validGrant },
      resource: { ...base.resource, isVault: true, classification: 'C3' },
      context: { ...base.context, purpose: 'support_debug' },
    });
    expect(vaultRes.allowed).toBe(false);
  });

  it('AZT-33: Impersonation sets impersonationBanner, denies writes unless writeApproved, denies Vault and young student messaging', () => {
    const base = makeBaseRequest({
      templateId: 'RT-02',
      scope: 'C',
      scopeTargetId: 'campus-1',
      action: 'tenancy.student.view',
    });
    const impersonatedSubject = {
      ...base.subject,
      impersonation: {
        realActorId: 'support-1',
        targetUserId: base.subject.userId,
        targetIsYoungStudent: true,
        writeApproved: false,
      },
    };

    const readRes = evaluate({ ...base, subject: impersonatedSubject });
    expect(readRes.allowed).toBe(true);
    expect(readRes.obligations.impersonationBanner).toBe(true);

    const writeDeniedRes = evaluate({
      ...base,
      action: 'tenancy.student.edit',
      resource: { ...base.resource, state: 'draft' },
      subject: impersonatedSubject,
    });
    expect(writeDeniedRes.allowed).toBe(false);

    const vaultDeniedRes = evaluate({
      ...base,
      action: 'wellbeing.health.view',
      resource: { ...base.resource, isVault: true, classification: 'C3' },
      context: { ...base.context, purpose: 'impersonate_check' },
      subject: impersonatedSubject,
    });
    expect(vaultDeniedRes.allowed).toBe(false);

    const messagingDeniedRes = evaluate({
      ...base,
      action: 'family.message.create',
      subject: impersonatedSubject,
    });
    expect(messagingDeniedRes.allowed).toBe(false);
  });

  it('AZT-34: AI retrieval channel enforces user rowFilter + aiPolicyDeniedFields + denies Vault', () => {
    const base = makeBaseRequest({
      templateId: 'RT-02',
      scope: 'C',
      scopeTargetId: 'campus-1',
      action: 'tenancy.student.view',
      channel: 'ai',
    });
    const req: AuthzRequest = {
      ...base,
      resource: {
        ...base.resource,
        aiPolicyDeniedFields: ['nationalId', 'medicalNotes'],
      },
    };
    const res = evaluate(req);
    expect(res.allowed).toBe(true);
    expect(res.rowFilter.excludeVault).toBe(true);
    expect(res.rowFilter.tenantId).toBe(TENANT_A);
    expect(res.fieldMask.hiddenFields).toEqual(
      expect.arrayContaining(['nationalId', 'medicalNotes']),
    );

    const vaultAiRes = evaluate({
      ...req,
      action: 'wellbeing.health.view',
      resource: { ...req.resource, isVault: true, classification: 'C3' },
      context: { ...req.context, purpose: 'ai_summary' },
    });
    expect(vaultAiRes.allowed).toBe(false);
  });

  it('AZT-35: Natural query on AI channel never bypasses user rowFilter (excludeVault true)', () => {
    const base = makeBaseRequest({
      templateId: 'RT-08',
      scope: 'K',
      scopeTargetId: 'course-1',
      action: 'academic.grade.list',
      channel: 'ai',
    });
    const req: AuthzRequest = {
      ...base,
      subject: {
        ...base.subject,
        relationships: [
          {
            kind: 'teaches',
            subjectId: base.subject.userId,
            targetId: 'course-1',
            tenantId: TENANT_A,
            validFrom: PAST,
            validUntil: FUTURE,
          },
        ],
      },
      resource: {
        ...base.resource,
        scope: { ...base.resource.scope, courseId: 'course-2' },
      },
    };
    const res = evaluate(req);
    expect(res.allowed).toBe(false);
    expect(res.rowFilter.excludeVault).toBe(true);
    expect(res.rowFilter.tenantId).toBe(TENANT_A);
  });

  it('AZT-36: API client key narrowed when grantor loses a permission (grantorPermissions intersection)', () => {
    const base = makeBaseRequest({
      templateId: 'RT-02',
      action: 'tenancy.student.export',
      channel: 'api',
    });
    const narrowedReq: AuthzRequest = {
      ...base,
      subject: {
        ...base.subject,
        roleAssignments: [],
        apiClient: {
          clientId: 'client-1',
          tenantId: TENANT_A,
          scopes: ['tenancy.student.view', 'tenancy.student.export'],
          grantorPermissions: ['tenancy.student.view'],
        },
      },
    };
    expect(evaluate(narrowedReq).allowed).toBe(false);

    const allowedReq: AuthzRequest = {
      ...narrowedReq,
      action: 'tenancy.student.view',
    };
    expect(evaluate(allowedReq).allowed).toBe(true);
  });

  it('AZT-37: API client key attempting actingAsUserId without hasExplicitUserDelegation denied', () => {
    const base = makeBaseRequest({
      templateId: 'RT-02',
      action: 'tenancy.student.view',
      channel: 'api',
    });
    const req: AuthzRequest = {
      ...base,
      subject: {
        ...base.subject,
        roleAssignments: [],
        apiClient: {
          clientId: 'client-1',
          tenantId: TENANT_A,
          scopes: ['tenancy.student.view'],
          grantorPermissions: ['tenancy.student.view'],
          actingAsUserId: 'user-target',
          hasExplicitUserDelegation: false,
        },
      },
    };
    expect(evaluate(req).allowed).toBe(false);
  });

  it('AZT-38: Sensitive role (RT-02/RT-13/RT-16) without hasMfa true is denied (NFR-SEC-02)', () => {
    const cases: readonly { templateId: RoleTemplateId; action: string }[] = [
      { templateId: 'RT-02', action: 'tenancy.student.view' },
      { templateId: 'RT-13', action: 'wellbeing.safeguarding.view' },
      { templateId: 'RT-16', action: 'finance.invoice.publish' },
    ];
    for (const c of cases) {
      const base = makeBaseRequest({
        templateId: c.templateId,
        scope: 'C',
        scopeTargetId: 'campus-1',
        action: c.action,
      });
      const res = evaluate({
        ...base,
        subject: { ...base.subject, hasMfa: false },
      });
      expect(res.allowed).toBe(false);
    }
  });

  it('AZT-39: Bulk export (exportRowCount > exportStepUpThreshold) with stale stepUpVerifiedAt denied', () => {
    const base = makeBaseRequest({
      templateId: 'RT-02',
      scope: 'C',
      scopeTargetId: 'campus-1',
      action: 'reports.export.export',
      channel: 'export',
    });
    const staleRes = evaluate({
      ...base,
      subject: { ...base.subject, stepUpVerifiedAt: STALE_STEP_UP },
      context: {
        ...base.context,
        exportRowCount: 500,
        exportStepUpThreshold: 100,
        stepUpWindowMinutes: 15,
      },
    });
    expect(staleRes.allowed).toBe(false);

    const freshRes = evaluate({
      ...base,
      subject: { ...base.subject, stepUpVerifiedAt: FRESH_STEP_UP },
      context: {
        ...base.context,
        exportRowCount: 500,
        exportStepUpThreshold: 100,
        stepUpWindowMinutes: 15,
      },
    });
    expect(freshRes.allowed).toBe(true);
  });

  it('AZT-40: Suspended account/membership or revoked session is denied on the very next request (AC-004)', () => {
    const base = makeBaseRequest({ templateId: 'RT-02', action: 'tenancy.student.view' });
    expect(
      evaluate({ ...base, subject: { ...base.subject, accountSuspended: true } }).allowed,
    ).toBe(false);
    expect(
      evaluate({ ...base, subject: { ...base.subject, membershipSuspended: true } }).allowed,
    ).toBe(false);
    expect(
      evaluate({ ...base, subject: { ...base.subject, sessionRevoked: true } }).allowed,
    ).toBe(false);
  });

  it('AZT-41: Disabled module or active kill switch denies access', () => {
    const base = makeBaseRequest({ templateId: 'RT-02', action: 'tenancy.student.view' });
    const disabledModuleRes = evaluate({
      ...base,
      context: {
        ...base.context,
        enabledModules: ['academic'],
      },
    });
    expect(disabledModuleRes.allowed).toBe(false);

    const killSwitchRes = evaluate({
      ...base,
      context: {
        ...base.context,
        killSwitches: ['tenancy'],
      },
    });
    expect(killSwitchRes.allowed).toBe(false);
  });

  it('AZT-42: Unknown permission not in closed 267-permission catalog denied', () => {
    expect(isKnownPermission('unknown.module.action')).toBe(false);
    const req = makeBaseRequest({
      templateId: 'RT-01',
      scope: 'T',
      scopeTargetId: TENANT_A,
      action: 'unknown.module.action',
    });
    expect(evaluate(req).allowed).toBe(false);
  });

  it('AZT-43: explain(req).decision matches evaluate(req) identically on allowed and primaryReasonCode', () => {
    const allowReq = makeBaseRequest({ templateId: 'RT-02', action: 'tenancy.student.view' });
    const allowEval = evaluate(allowReq);
    const allowExplain = explain(allowReq);
    expect(allowExplain.decision.allowed).toBe(allowEval.allowed);
    expect(allowExplain.decision.primaryReasonCode).toBe(allowEval.primaryReasonCode);

    const denyReq = makeBaseRequest({
      templateId: 'RT-02',
      action: 'tenancy.student.view',
      resourceTenantId: TENANT_B,
    });
    const denyEval = evaluate(denyReq);
    const denyExplain = explain(denyReq);
    expect(denyExplain.decision.allowed).toBe(denyEval.allowed);
    expect(denyExplain.decision.primaryReasonCode).toBe(denyEval.primaryReasonCode);
  });

  it('AZT-44: Majority age reached: guardian loses non-educational rights; educational access follows majorityAllowsGuardianEducation', () => {
    const base = makeBaseRequest({
      templateId: 'RT-30',
      scope: 'G',
      scopeTargetId: 'student-1',
      action: 'finance.statement.view',
    });
    const adultChildSubject = {
      ...base.subject,
      relationships: [
        {
          kind: 'guardian_of' as const,
          subjectId: base.subject.userId,
          targetId: 'student-1',
          tenantId: TENANT_A,
          validFrom: PAST,
          validUntil: FUTURE,
          rights: ['academic_view' as const, 'financial' as const, 'pickup' as const, 'health_consent' as const],
          studentAge: 18,
          majorityAge: 18,
        },
        {
          kind: 'pays_for' as const,
          subjectId: base.subject.userId,
          targetId: 'account-1',
          tenantId: TENANT_A,
          validFrom: PAST,
          validUntil: FUTURE,
        },
      ],
    };
    const adultChildResource = {
      ...base.resource,
      studentAge: 18,
      majorityAge: 18,
    };

    expect(
      evaluate({
        ...base,
        subject: adultChildSubject,
        resource: adultChildResource,
        action: 'finance.statement.view',
      }).allowed,
    ).toBe(false);

    expect(
      evaluate({
        ...base,
        subject: adultChildSubject,
        resource: { ...adultChildResource, isVault: true, classification: 'C3' },
        context: { ...base.context, purpose: 'guardian_view' },
        action: 'wellbeing.health.view',
      }).allowed,
    ).toBe(false);

    expect(
      evaluate({
        ...base,
        subject: adultChildSubject,
        resource: adultChildResource,
        action: 'academic.grade.view',
        context: { ...base.context, majorityAllowsGuardianEducation: true },
      }).allowed,
    ).toBe(true);

    expect(
      evaluate({
        ...base,
        subject: adultChildSubject,
        resource: adultChildResource,
        action: 'academic.grade.view',
        context: { ...base.context, majorityAllowsGuardianEducation: false },
      }).allowed,
    ).toBe(false);
  });

  it('AZT-45: Underage student (studentAge < studentMinMessagingAge) denied student-to-student family.message.create', () => {
    const base = makeBaseRequest({
      userId: 'student-1',
      templateId: 'RT-31',
      scope: 'O',
      scopeTargetId: 'student-1',
      action: 'family.message.create',
    });
    const req: AuthzRequest = {
      ...base,
      resource: {
        ...base.resource,
        ownerId: 'student-1',
        studentId: 'student-1',
        studentAge: 10,
      },
      context: {
        ...base.context,
        studentMinMessagingAge: 13,
      },
    };
    expect(evaluate(req).allowed).toBe(false);
  });
});
