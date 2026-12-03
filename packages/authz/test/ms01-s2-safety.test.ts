import { describe, expect, it } from 'vitest';
import { evaluate, getRoleTemplate } from '../src/index.js';
import type {
  AuthzRequest,
  LiveRelationshipKind,
  RelationshipTuple,
  RoleTemplateId,
  ScopeCode,
} from '../src/types.js';

const TENANT_A = '0190f5a0-0000-7000-8000-00000000000a';
const NOW = new Date('2026-12-01T12:00:00Z');
const FRESH_STEP_UP = new Date('2026-12-01T11:55:00Z');
const PAST = new Date('2026-11-01T00:00:00Z');
const FUTURE = new Date('2027-06-01T00:00:00Z');

// Core modules WITHOUT 'wellbeing' (tenant did not purchase module.behaviour / PKG-WELL).
const CORE_MODULES_WITHOUT_WELLBEING = [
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
] as const;

function targetIdForScope(scope: ScopeCode, userId: string): string {
  switch (scope) {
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
      return 'account-1';
    case 'O':
      return userId;
    case 'PLATFORM':
      return 'platform';
  }
}

function buildSafetyRequest(opts: {
  templateId: RoleTemplateId;
  action: string;
  resourceType: string;
  hasMfa?: boolean;
  isVault?: boolean;
  enabledModules?: readonly string[];
  entitlements?: readonly string[];
  killSwitches?: readonly string[];
  relationships?: readonly RelationshipTuple[];
}): AuthzRequest {
  const userId = `user-${opts.templateId.toLowerCase()}`;
  const template = getRoleTemplate(opts.templateId);
  const matchingGrant = template?.grants.find((g) => g.permission === opts.action);
  const scope = matchingGrant?.scope ?? template?.defaultScope ?? 'C';

  return {
    subject: {
      userId,
      tenantId: TENANT_A,
      hasMfa: opts.hasMfa ?? true,
      stepUpVerifiedAt: FRESH_STEP_UP,
      assuranceLevel: 2,
      roleAssignments: [
        {
          id: `ra-${opts.templateId}`,
          roleId: `role-${opts.templateId}`,
          templateId: opts.templateId,
          scope,
          scopeTargetId: targetIdForScope(scope, userId),
          validFrom: PAST,
          validUntil: FUTURE,
        },
      ],
      relationships: opts.relationships ?? [],
    },
    resource: {
      type: opts.resourceType,
      id: 'res-safety-1',
      tenantId: TENANT_A,
      scope: {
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
      },
      state: 'published',
      classification: opts.isVault ? 'C3' : 'C2',
      studentId: 'student-1',
      studentAge: 14,
      majorityAge: 18,
      isVault: opts.isVault ?? false,
    },
    action: opts.action,
    context: {
      tenantId: TENANT_A,
      now: NOW,
      enabledModules: opts.enabledModules ?? [...CORE_MODULES_WITHOUT_WELLBEING],
      entitlements: opts.entitlements ?? [...CORE_MODULES_WITHOUT_WELLBEING],
      killSwitches: opts.killSwitches,
      channel: 'web',
      purpose: 'safety_alert_or_report',
      stepUpWindowMinutes: 15,
      requiredGuardianAssurance: 1,
      majorityAllowsGuardianEducation: true,
    },
  };
}

function makeRelationship(
  kind: LiveRelationshipKind,
  subjectId: string,
  targetId: string,
): RelationshipTuple {
  return {
    kind,
    subjectId,
    targetId,
    tenantId: TENANT_A,
    validFrom: PAST,
    validUntil: FUTURE,
    revoked: false,
    ...(kind === 'guardian_of'
      ? {
          rights: ['academic_view', 'health_consent'] as const,
          custodyRestricted: false,
          studentAge: 14,
          majorityAge: 18,
        }
      : {}),
  };
}

describe('F4 Core-Safety Rule (T139 §7.1): safeguarding intake & health alerts without wellbeing entitlement', () => {
  it('allows wellbeing.safeguarding.create for RT-02, RT-06, RT-08, and RT-13 even when wellbeing is not enabled or entitled', () => {
    const roles: readonly { templateId: RoleTemplateId; rel?: { kind: LiveRelationshipKind; targetId: string } }[] = [
      { templateId: 'RT-02' },
      { templateId: 'RT-06', rel: { kind: 'heads', targetId: 'dept-1' } },
      { templateId: 'RT-08', rel: { kind: 'teaches', targetId: 'course-1' } },
      { templateId: 'RT-13' },
    ];

    for (const entry of roles) {
      const userId = `user-${entry.templateId.toLowerCase()}`;
      const req = buildSafetyRequest({
        templateId: entry.templateId,
        action: 'wellbeing.safeguarding.create',
        resourceType: 'wellbeing.safeguarding',
        relationships: entry.rel ? [makeRelationship(entry.rel.kind, userId, entry.rel.targetId)] : [],
      });

      const decision = evaluate(req);
      expect(decision.allowed).toBe(true);
      expect(decision.httpStatusHint).toBe(200);
    }
  });

  it('allows wellbeing.health.view_alert for RT-04, RT-08, RT-14 (with MFA), and RT-30 (with relationship) without wellbeing entitlement', () => {
    const rt04Decision = evaluate(
      buildSafetyRequest({
        templateId: 'RT-04',
        action: 'wellbeing.health.view_alert',
        resourceType: 'wellbeing.health',
      }),
    );
    expect(rt04Decision.allowed).toBe(true);
    expect(rt04Decision.httpStatusHint).toBe(200);

    const rt08User = 'user-rt-08';
    const rt08Decision = evaluate(
      buildSafetyRequest({
        templateId: 'RT-08',
        action: 'wellbeing.health.view_alert',
        resourceType: 'wellbeing.health',
        relationships: [makeRelationship('teaches', rt08User, 'course-1')],
      }),
    );
    expect(rt08Decision.allowed).toBe(true);
    expect(rt08Decision.httpStatusHint).toBe(200);

    const rt14User = 'user-rt-14';
    const rt14WithMfa = evaluate(
      buildSafetyRequest({
        templateId: 'RT-14',
        action: 'wellbeing.health.view_alert',
        resourceType: 'wellbeing.health',
        hasMfa: true,
        relationships: [makeRelationship('cares_for', rt14User, 'campus-1')],
      }),
    );
    expect(rt14WithMfa.allowed).toBe(true);
    expect(rt14WithMfa.httpStatusHint).toBe(200);

    // RT-14 is a sensitive role and remains subject to MFA even under F4 core-safety.
    const rt14NoMfa = evaluate(
      buildSafetyRequest({
        templateId: 'RT-14',
        action: 'wellbeing.health.view_alert',
        resourceType: 'wellbeing.health',
        hasMfa: false,
        relationships: [makeRelationship('cares_for', rt14User, 'campus-1')],
      }),
    );
    expect(rt14NoMfa.allowed).toBe(false);

    const rt30User = 'user-rt-30';
    const rt30Decision = evaluate(
      buildSafetyRequest({
        templateId: 'RT-30',
        action: 'wellbeing.health.view_alert',
        resourceType: 'wellbeing.health',
        relationships: [makeRelationship('guardian_of', rt30User, 'student-1')],
      }),
    );
    expect(rt30Decision.allowed).toBe(true);
    expect(rt30Decision.httpStatusHint).toBe(200);
  });

  it('still denies wellbeing.behaviour.view and wellbeing.safeguarding.view when wellbeing module/entitlement is absent', () => {
    const rt13User = 'user-rt-13';
    const cases = [
      {
        templateId: 'RT-02' as const,
        action: 'wellbeing.behaviour.view',
        resourceType: 'wellbeing.behaviour',
        isVault: false,
        relationships: [] as readonly RelationshipTuple[],
      },
      {
        templateId: 'RT-13' as const,
        action: 'wellbeing.safeguarding.view',
        resourceType: 'wellbeing.safeguarding',
        isVault: true,
        relationships: [makeRelationship('case_team', rt13User, 'case-1')],
      },
    ];

    for (const c of cases) {
      const bothMissing = evaluate(
        buildSafetyRequest({
          templateId: c.templateId,
          action: c.action,
          resourceType: c.resourceType,
          isVault: c.isVault,
          relationships: c.relationships,
        }),
      );
      expect(bothMissing.allowed).toBe(false);
      expect(['MODULE_DISABLED', 'MODULE_NOT_ENTITLED']).toContain(bothMissing.primaryReasonCode);

      const entitlementMissing = evaluate(
        buildSafetyRequest({
          templateId: c.templateId,
          action: c.action,
          resourceType: c.resourceType,
          isVault: c.isVault,
          relationships: c.relationships,
          enabledModules: [...CORE_MODULES_WITHOUT_WELLBEING, 'wellbeing'],
          entitlements: [...CORE_MODULES_WITHOUT_WELLBEING],
        }),
      );
      expect(entitlementMissing.allowed).toBe(false);
      expect(['MODULE_DISABLED', 'MODULE_NOT_ENTITLED']).toContain(entitlementMissing.primaryReasonCode);
    }
  });

  it('still blocks wellbeing.safeguarding.create when module or action kill switch is active', () => {
    const moduleKilled = evaluate(
      buildSafetyRequest({
        templateId: 'RT-02',
        action: 'wellbeing.safeguarding.create',
        resourceType: 'wellbeing.safeguarding',
        killSwitches: ['wellbeing'],
      }),
    );
    expect(moduleKilled.allowed).toBe(false);
    expect(moduleKilled.primaryReasonCode).toBe('KILL_SWITCH_ACTIVE');

    const actionKilled = evaluate(
      buildSafetyRequest({
        templateId: 'RT-13',
        action: 'wellbeing.safeguarding.create',
        resourceType: 'wellbeing.safeguarding',
        killSwitches: ['wellbeing.safeguarding.create'],
      }),
    );
    expect(actionKilled.allowed).toBe(false);
    expect(actionKilled.primaryReasonCode).toBe('KILL_SWITCH_ACTIVE');
  });
});
