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
    targetRoleTemplates: z.array(z.string()).min(1).default(['RT-02']),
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
export { z };
