import { describe, expect, it } from 'vitest';
import { evaluate, validateExplicitDeny } from '../src/index.js';
import type { AuthzRequest } from '../src/types.js';

const TENANT_A = 'tenant-a';
const NOW = new Date('2026-12-01T12:00:00Z');
const FRESH = new Date('2026-12-01T11:55:00Z');
const PAST = new Date('2026-11-01T00:00:00Z');
const FUTURE = new Date('2027-06-01T00:00:00Z');

function reqBase(overrides?: Partial<AuthzRequest>): AuthzRequest {
  return {
    subject: {
      userId: 'user-1',
      tenantId: TENANT_A,
      hasMfa: true,
      stepUpVerifiedAt: FRESH,
      roleAssignments: [
        { id: 'ra-1', roleId: 'RT-02', templateId: 'RT-02', scope: 'C', scopeTargetId: 'campus-1', validFrom: PAST, validUntil: FUTURE },
      ],
      relationships: [],
    },
    resource: {
      type: 'tenancy.student',
      id: 'res-1',
      tenantId: TENANT_A,
      scope: { tenantId: TENANT_A, campusId: 'campus-1', studentId: 'student-1' },
      state: 'draft',
      studentId: 'student-1',
    },
    action: 'tenancy.student.edit',
    context: {
      tenantId: TENANT_A,
      now: NOW,
      enabledModules: ['tenancy', 'wellbeing', 'finance', 'inspection', 'authz'],
      entitlements: ['tenancy', 'wellbeing', 'finance', 'inspection', 'authz'],
      channel: 'web',
    },
    ...overrides,
  };
}

describe('Cold Review Remediation Hardening (B3, B4, H1, H4, M1-M3, L1-L2)', () => {
  it('B3: RT-O1 role assignment automatically denies all writes in its scope without an ExplicitDeny entry', () => {
    const base = reqBase();
    const withReadOnly = reqBase({
      subject: {
        ...base.subject,
        roleAssignments: [
          ...base.subject.roleAssignments,
          { id: 'ra-ro', roleId: 'RT-O1', templateId: 'RT-O1', scope: 'C', scopeTargetId: 'campus-1', validFrom: PAST, validUntil: FUTURE },
        ],
      },
    });
    const writeRes = evaluate(withReadOnly);
    expect(writeRes.allowed).toBe(false);
    expect(writeRes.matchedDeny?.reasonCode).toBe('RT_O1_READ_ONLY');

    const readRes = evaluate({ ...withReadOnly, action: 'tenancy.student.view' });
    expect(readRes.allowed).toBe(true);

    const otherCampusWrite = evaluate({
      ...withReadOnly,
      subject: {
        ...withReadOnly.subject,
        roleAssignments: [
          ...withReadOnly.subject.roleAssignments,
          { id: 'ra-c2', roleId: 'RT-02', templateId: 'RT-02', scope: 'C', scopeTargetId: 'campus-2', validFrom: PAST, validUntil: FUTURE },
        ],
      },
      resource: { ...base.resource, scope: { tenantId: TENANT_A, campusId: 'campus-2' } },
    });
    expect(otherCampusWrite.allowed).toBe(true);
  });

  it('B4: cloned role from RT-02 with customPermissions cannot bypass neverGrants to reach Vault', () => {
    const clonedVaultReq = reqBase({
      action: 'wellbeing.safeguarding.view',
      subject: {
        userId: 'user-1',
        tenantId: TENANT_A,
        hasMfa: true,
        stepUpVerifiedAt: FRESH,
        roleAssignments: [
          {
            id: 'ra-cloned',
            roleId: 'custom-rt02-clone',
            templateId: 'RT-02',
            customPermissions: ['tenancy.student.view', 'wellbeing.safeguarding.view'],
            scope: 'C',
            scopeTargetId: 'campus-1',
          },
        ],
        relationships: [],
      },
      resource: {
        type: 'wellbeing.safeguarding',
        tenantId: TENANT_A,
        scope: { tenantId: TENANT_A, campusId: 'campus-1', caseId: 'case-1' },
        isVault: true,
        classification: 'C3',
      },
      context: { ...reqBase().context, purpose: 'bypass_attempt' },
    });
    expect(evaluate(clonedVaultReq).allowed).toBe(false);
  });

  it('H4: omitting enabledModules or entitlements fails closed in Step 2', () => {
    const base = reqBase({ action: 'tenancy.student.view' });
    expect(evaluate({ ...base, context: { tenantId: TENANT_A, now: NOW } }).allowed).toBe(false);
    expect(evaluate({ ...base, context: { tenantId: TENANT_A, now: NOW, enabledModules: ['tenancy'] } }).allowed).toBe(false);
  });

  it('M1: RT-21 (DPO) gets FR-01 masked national ID and cannot view full official ID', () => {
    const dpoBase = reqBase({
      subject: {
        userId: 'dpo-1',
        tenantId: TENANT_A,
        hasMfa: true,
        stepUpVerifiedAt: FRESH,
        roleAssignments: [{ id: 'ra-dpo', roleId: 'RT-21', templateId: 'RT-21', scope: 'T', scopeTargetId: TENANT_A }],
        relationships: [],
      },
      action: 'tenancy.student.view',
    });
    const studentView = evaluate(dpoBase);
    expect(studentView.allowed).toBe(true);
    expect(studentView.fieldMask.appliedRestrictions).toContain('FR-01');
    expect(evaluate({ ...dpoBase, action: 'tenancy.identity_document.view_full' }).allowed).toBe(false);
  });

  it('M2: financial approval delegation denied unless both delegator and delegate hold sensitive approver role', () => {
    const delBase = reqBase({
      action: 'finance.discount.approve',
      subject: {
        userId: 'delegate-1',
        tenantId: TENANT_A,
        hasMfa: true,
        stepUpVerifiedAt: FRESH,
        roleAssignments: [{ id: 'ra-acc', roleId: 'RT-16', templateId: 'RT-16', scope: 'C', scopeTargetId: 'campus-1' }],
        relationships: [],
        delegations: [
          {
            id: 'del-fin',
            delegatorId: 'approver-1',
            delegateId: 'delegate-1',
            permissions: ['finance.discount.approve'],
            scope: 'C',
            scopeTargetId: 'campus-1',
            delegatorHasPermissions: true,
            delegatorHasSensitiveRole: true,
          },
        ],
      },
    });
    expect(evaluate(delBase).allowed).toBe(false);
  });

  it('M3: emergency access denied when staff assignment is on another campus', () => {
    const otherCampusEmergency = reqBase({
      action: 'wellbeing.health.emergency_access',
      subject: {
        userId: 'principal-c2',
        tenantId: TENANT_A,
        hasMfa: true,
        stepUpVerifiedAt: FRESH,
        roleAssignments: [{ id: 'ra-p2', roleId: 'RT-04', templateId: 'RT-04', scope: 'C', scopeTargetId: 'campus-2' }],
        relationships: [],
        emergencyGrants: [
          {
            id: 'emg-1',
            tenantId: TENANT_A,
            studentId: 'student-1',
            reason: 'ASTHMA',
            validUntil: new Date(NOW.getTime() + 20 * 60_000),
          },
        ],
      },
      resource: {
        type: 'wellbeing.health',
        tenantId: TENANT_A,
        scope: { tenantId: TENANT_A, campusId: 'campus-1', studentId: 'student-1' },
        studentId: 'student-1',
        isVault: true,
      },
      context: { ...reqBase().context, purpose: 'emergency_medical' },
    });
    expect(evaluate(otherCampusEmergency).allowed).toBe(false);
  });

  it('L1: failed RT-P2 supportGrant does not block another active role assignment on the same user', () => {
    const multiAssign = reqBase({
      action: 'tenancy.student.view',
      subject: {
        userId: 'dual-1',
        tenantId: TENANT_A,
        hasMfa: true,
        stepUpVerifiedAt: FRESH,
        roleAssignments: [
          { id: 'ra-sup', roleId: 'RT-P2', templateId: 'RT-P2', scope: 'C', scopeTargetId: 'campus-1' },
          { id: 'ra-adm', roleId: 'RT-02', templateId: 'RT-02', scope: 'C', scopeTargetId: 'campus-1' },
        ],
        relationships: [],
      },
    });
    expect(evaluate(multiAssign).allowed).toBe(true);
  });

  it('L2: validateExplicitDeny requires validUntil and enforces ESC-1 for resource and all_writes patterns', () => {
    const missingExpiry = validateExplicitDeny({
      actorId: 'admin-1',
      actorPermissions: ['authz.deny.create', 'tenancy.student.view'],
      targetUserId: 'teacher-1',
      deny: {
        id: 'd-1',
        tenantId: TENANT_A,
        targetType: 'user',
        targetId: 'teacher-1',
        patternType: 'permission',
        permission: 'tenancy.student.view',
        scope: 'C',
        scopeTargetId: 'campus-1',
        reasonCode: 'TEST',
      },
    });
    expect(missingExpiry.valid).toBe(false);

    const resourceEsc = validateExplicitDeny({
      actorId: 'admin-1',
      actorPermissions: ['authz.deny.create', 'finance.invoice.view'],
      targetUserId: 'acc-1',
      deny: {
        id: 'd-2',
        tenantId: TENANT_A,
        targetType: 'user',
        targetId: 'acc-1',
        patternType: 'resource',
        resource: 'finance.invoice',
        scope: 'C',
        scopeTargetId: 'campus-1',
        reasonCode: 'TEST',
        validUntil: FUTURE,
      },
    });
    expect(resourceEsc.valid).toBe(false);

    const allWritesEsc = validateExplicitDeny({
      actorId: 'admin-1',
      actorPermissions: ['authz.deny.create'],
      targetUserId: 'teacher-1',
      deny: {
        id: 'd-3',
        tenantId: TENANT_A,
        targetType: 'user',
        targetId: 'teacher-1',
        patternType: 'all_writes',
        scope: 'C',
        scopeTargetId: 'campus-1',
        reasonCode: 'TEST',
        validUntil: FUTURE,
      },
    });
    expect(allWritesEsc.valid).toBe(false);
  });
});
