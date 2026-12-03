// Single source of truth for request/response contracts (NFR-MNT-04). The API derives its DTOs from these
// schemas with nestjs-zod, and the OpenAPI 3.1 document is generated from them. No class-validator.
import { z } from 'zod';

export const Uuid = z.uuid();
export const Locale = z.enum(['ar', 'en']).meta({ id: 'Locale' });

/** Problem details with bilingual native messages (T110 §4.2). `code` is stable; text comes from the catalog. */
export const ProblemSchema = z
  .object({
    type: z.string(),
    code: z.string(),
    status: z.int(),
    title: z.string(),
    detail: z.string().optional(),
    errors: z.array(z.object({ field: z.string(), code: z.string() })).optional(),
    traceId: z.string(),
  })
  .meta({ id: 'Problem' });

export const HealthSchema = z
  .object({
    status: z.literal('ok'),
    profile: z.enum(['demo', 'lan', 'cell', 'test']),
    database: z.literal('ok'),
    version: z.string(),
  })
  .meta({ id: 'Health' });

export const MeSchema = z
  .object({
    userId: z.string(),
    email: z.email(),
    tenantId: Uuid,
    roles: z.array(z.string()),
    assuranceLevel: z.int().min(0).max(3).default(0),
    hasMfa: z.boolean().default(false),
    stepUpActive: z.boolean().default(false),
  })
  .meta({ id: 'Me' });

export const FileUploadedSchema = z
  .object({
    id: Uuid,
    filename: z.string(),
    contentType: z.string(),
    size: z.int().nonnegative(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .meta({ id: 'FileUploaded' });

export const ResolutionStepSchema = z.object({
  layer: z.string(),
  source: z.string(),
  value: z.unknown(),
  outcome: z.enum(['default', 'applied', 'tightened', 'rejected', 'invalid', 'ops_kill']),
  reason: z.string().optional(),
  excluded: z.array(z.string()).optional(),
});

export const EffectiveSettingSchema = z
  .object({
    key: z.string(),
    value: z.unknown(),
    kind: z.enum(['compliance', 'ceiling', 'preference', 'entitlement', 'ops']),
    merge: z.enum(['locked', 'min', 'max', 'intersection', 'union', 'override']),
    ownerLayer: z.string(),
    trace: z.array(ResolutionStepSchema),
  })
  .meta({ id: 'EffectiveSetting' });

export const EffectiveSettingsSchema = z
  .object({
    schoolId: Uuid,
    country: z.string(),
    curriculum: z.string(),
    settings: z.array(EffectiveSettingSchema),
  })
  .meta({ id: 'EffectiveSettings' });

export const CreateSchoolSchema = z
  .object({
    nameAr: z.string().min(2).max(200),
    nameEn: z.string().min(2).max(200),
    curriculumProfile: z.string().min(1).max(40),
  })
  .meta({ id: 'CreateSchool' });

export const SchoolSchema = z
  .object({
    id: Uuid,
    nameAr: z.string(),
    nameEn: z.string(),
    curriculumProfile: z.string(),
    replayed: z.boolean(),
  })
  .meta({ id: 'School' });

/** Synthetic certificate request (MS-00 smoke for Arabic PDF rendering). */
export const CertificateRequestSchema = z
  .object({
    studentNameAr: z.string().min(2).max(120),
    studentNameEn: z.string().min(2).max(120),
    gradeAr: z.string().min(1).max(60),
    locale: Locale,
  })
  .meta({ id: 'CertificateRequest' });

export const DocumentStatusSchema = z
  .object({
    id: Uuid,
    status: z.enum(['queued', 'ready']),
    sizeBytes: z.int().nonnegative().optional(),
  })
  .meta({ id: 'DocumentStatus' });

export const AuthzExplainRequestSchema = z
  .object({
    targetUserId: z.string().min(1),
    resourceType: z.string().min(1),
    resourceId: z.string().optional(),
    action: z.string().min(1),
    campusId: z.string().optional(),
    purpose: z.string().optional(),
  })
  .meta({ id: 'AuthzExplainRequest' });

export const AuthzDecisionStepSchema = z.object({
  step: z.int().min(1).max(7),
  name: z.string(),
  passed: z.boolean(),
  reasonCode: z.string(),
  detail: z.string().optional(),
});

export const AuthzExplainResponseSchema = z
  .object({
    allowed: z.boolean(),
    httpStatusHint: z.int(),
    primaryReasonCode: z.string(),
    vaultRedacted: z.boolean(),
    adminSummary: z.object({ ar: z.string(), en: z.string() }),
    userMessage: z.object({ ar: z.string(), en: z.string() }),
    steps: z.array(AuthzDecisionStepSchema),
  })
  .meta({ id: 'AuthzExplainResponse' });

export const AuthzSimulateRequestSchema = z
  .object({
    baseTemplateId: z.string().optional(),
    proposedRoleName: z.string().min(1),
    currentPermissions: z.array(z.string()),
    proposedPermissions: z.array(z.string()),
    scope: z.enum(['T', 'C', 'P', 'L', 'D', 'S', 'K', 'Q', 'M', 'N', 'G', 'A', 'O']),
    affectedUserIds: z.array(z.string()).default([]),
  })
  .meta({ id: 'AuthzSimulateRequest' });

export const AuthzSimulateResponseSchema = z
  .object({
    affectedUserCount: z.int().nonnegative(),
    gained: z.array(z.string()),
    lost: z.array(z.string()),
    guaranteeViolations: z.array(z.string()),
    dependencyViolations: z.array(z.string()),
    escalationViolations: z.array(z.string()),
    requiresApproval: z.boolean(),
    summary: z.object({ ar: z.string(), en: z.string() }),
  })
  .meta({ id: 'AuthzSimulateResponse' });

export const TotpEnrollResponseSchema = z
  .object({
    secret: z.string().min(16),
    otpauthUri: z.string().min(10),
  })
  .meta({ id: 'TotpEnrollResponse' });

export const TotpVerifyRequestSchema = z
  .object({
    code: z.string().regex(/^\d{6}$/),
  })
  .meta({ id: 'TotpVerifyRequest' });

export const StepUpRequestSchema = z
  .object({
    totpCode: z.string().regex(/^\d{6}$/).optional(),
    password: z.string().min(1).max(200).optional(),
  })
  .refine((v) => Boolean(v.totpCode || v.password), { message: 'totpCode or password required' })
  .meta({ id: 'StepUpRequest' });

export const SessionSecurityResponseSchema = z
  .object({
    mfaVerified: z.boolean(),
    stepUpVerifiedAt: z.string().optional(),
  })
  .meta({ id: 'SessionSecurityResponse' });

export const SuspendAccountRequestSchema = z
  .object({
    reason: z.string().min(5).max(300),
  })
  .meta({ id: 'SuspendAccountRequest' });

export const SuspendAccountResponseSchema = z
  .object({
    userId: z.string(),
    status: z.literal('suspended'),
  })
  .meta({ id: 'SuspendAccountResponse' });

export const UpdateGuardianAssuranceRequestSchema = z
  .object({
    assuranceLevel: z.int().min(0).max(3),
    evidenceRef: z.string().min(3).max(200),
  })
  .meta({ id: 'UpdateGuardianAssuranceRequest' });

export const GuardianAssuranceResponseSchema = z
  .object({
    userId: z.string(),
    assuranceLevel: z.int().min(0).max(3),
  })
  .meta({ id: 'GuardianAssuranceResponse' });

export const CreateIdentityDocumentRequestSchema = z
  .object({
    personId: Uuid,
    ownerUserId: z.string().min(1).optional(),
    schoolId: Uuid.optional(),
    docType: z.enum(['national_id', 'passport', 'residency_permit']),
    number: z.string().min(4).max(40),
  })
  .meta({ id: 'CreateIdentityDocumentRequest' });

export const IdentityDocumentMaskedSchema = z
  .object({
    id: Uuid,
    personId: Uuid,
    schoolId: Uuid.nullable(),
    docType: z.enum(['national_id', 'passport', 'residency_permit']),
    numberMasked: z.string(),
  })
  .meta({ id: 'IdentityDocumentMasked' });

export const IdentityDocumentFullSchema = z
  .object({
    id: Uuid,
    personId: Uuid,
    schoolId: Uuid.nullable(),
    docType: z.enum(['national_id', 'passport', 'residency_permit']),
    numberMasked: z.string(),
    numberPlaintext: z.string(),
  })
  .meta({ id: 'IdentityDocumentFull' });

export const SafeguardingDocViewRequestSchema = z
  .object({
    reason: z.string().min(10).max(500),
  })
  .meta({ id: 'SafeguardingDocViewRequest' });

export const SupportGrantModuleSchema = z.enum([
  'academic',
  'admissions',
  'ai',
  'attendance',
  'authz',
  'calendar',
  'config',
  'family',
  'finance',
  'govx',
  'hub',
  'iam',
  'inspection',
  'notify',
  'reports',
  'tenancy',
  'transport',
  'trust',
  'workflow',
]);

export const CreateSupportGrantRequestSchema = z
  .object({
    supportUserId: z.string().min(1),
    modules: z.array(SupportGrantModuleSchema).min(1),
    durationHours: z.number().positive(),
    reason: z.string().min(5).max(500),
  })
  .meta({ id: 'CreateSupportGrantRequest' });

export const SupportGrantResponseSchema = z
  .object({
    id: Uuid,
    supportUserId: z.string(),
    approvedBy: z.string(),
    status: z.enum(['active', 'revoked', 'expired']),
    modules: z.array(z.string()),
    reason: z.string(),
    validUntil: z.string(),
    revokedAt: z.string().optional(),
  })
  .meta({ id: 'SupportGrantResponse' });

export const SupportGrantListResponseSchema = z
  .object({
    grants: z.array(SupportGrantResponseSchema),
  })
  .meta({ id: 'SupportGrantListResponse' });

export const AuditChainVerifyResponseSchema = z
  .object({
    valid: z.boolean(),
    count: z.int().nonnegative(),
    lastSeq: z.int().nonnegative(),
    headHash: z.string(),
    brokenAtSeq: z.int().positive().nullable(),
  })
  .meta({ id: 'AuditChainVerifyResponse' });

export type Problem = z.infer<typeof ProblemSchema>;
export type Health = z.infer<typeof HealthSchema>;
export type Me = z.infer<typeof MeSchema>;
export type FileUploaded = z.infer<typeof FileUploadedSchema>;
export type EffectiveSettings = z.infer<typeof EffectiveSettingsSchema>;
export type CreateSchool = z.infer<typeof CreateSchoolSchema>;
export type School = z.infer<typeof SchoolSchema>;
export type CertificateRequest = z.infer<typeof CertificateRequestSchema>;
export type DocumentStatus = z.infer<typeof DocumentStatusSchema>;
export type AuthzExplainRequest = z.infer<typeof AuthzExplainRequestSchema>;
export type AuthzExplainResponse = z.infer<typeof AuthzExplainResponseSchema>;
export type AuthzSimulateRequest = z.infer<typeof AuthzSimulateRequestSchema>;
export type AuthzSimulateResponse = z.infer<typeof AuthzSimulateResponseSchema>;
export type TotpEnrollResponse = z.infer<typeof TotpEnrollResponseSchema>;
export type TotpVerifyRequest = z.infer<typeof TotpVerifyRequestSchema>;
export type StepUpRequest = z.infer<typeof StepUpRequestSchema>;
export type SessionSecurityResponse = z.infer<typeof SessionSecurityResponseSchema>;
export type SuspendAccountRequest = z.infer<typeof SuspendAccountRequestSchema>;
export type SuspendAccountResponse = z.infer<typeof SuspendAccountResponseSchema>;
export type UpdateGuardianAssuranceRequest = z.infer<typeof UpdateGuardianAssuranceRequestSchema>;
export type GuardianAssuranceResponse = z.infer<typeof GuardianAssuranceResponseSchema>;
export type CreateIdentityDocumentRequest = z.infer<typeof CreateIdentityDocumentRequestSchema>;
export type IdentityDocumentMasked = z.infer<typeof IdentityDocumentMaskedSchema>;
export type IdentityDocumentFull = z.infer<typeof IdentityDocumentFullSchema>;
export type SafeguardingDocViewRequest = z.infer<typeof SafeguardingDocViewRequestSchema>;
export type CreateSupportGrantRequest = z.infer<typeof CreateSupportGrantRequestSchema>;
export type SupportGrantResponse = z.infer<typeof SupportGrantResponseSchema>;
export type SupportGrantListResponse = z.infer<typeof SupportGrantListResponseSchema>;
export type AuditChainVerifyResponse = z.infer<typeof AuditChainVerifyResponseSchema>;
export { z };
