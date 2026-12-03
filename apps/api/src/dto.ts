import { createZodDto } from 'nestjs-zod';
import {
  AuditChainVerifyResponseSchema,
  AuthzExplainRequestSchema,
  AuthzExplainResponseSchema,
  AuthzSimulateRequestSchema,
  AuthzSimulateResponseSchema,
  CertificateRequestSchema,
  CreateIdentityDocumentRequestSchema,
  CreateSchoolSchema,
  CreateSupportGrantRequestSchema,
  DocumentStatusSchema,
  EffectiveSettingsSchema,
  FileUploadedSchema,
  GuardianAssuranceResponseSchema,
  HealthSchema,
  IdentityDocumentFullSchema,
  IdentityDocumentMaskedSchema,
  MeSchema,
  ProblemSchema,
  SafeguardingDocViewRequestSchema,
  SchoolSchema,
  SessionSecurityResponseSchema,
  StepUpRequestSchema,
  SupportGrantListResponseSchema,
  SupportGrantResponseSchema,
  SuspendAccountRequestSchema,
  SuspendAccountResponseSchema,
  TotpEnrollResponseSchema,
  TotpVerifyRequestSchema,
  UpdateGuardianAssuranceRequestSchema,
} from '@pc/contracts';

export class HealthDto extends createZodDto(HealthSchema) {}
export class MeDto extends createZodDto(MeSchema) {}
export class FileUploadedDto extends createZodDto(FileUploadedSchema) {}
export class EffectiveSettingsDto extends createZodDto(EffectiveSettingsSchema) {}
export class CreateSchoolDto extends createZodDto(CreateSchoolSchema) {}
export class SchoolDto extends createZodDto(SchoolSchema) {}
export class CertificateRequestDto extends createZodDto(CertificateRequestSchema) {}
export class DocumentStatusDto extends createZodDto(DocumentStatusSchema) {}
export class ProblemDto extends createZodDto(ProblemSchema) {}
export class AuthzExplainRequestDto extends createZodDto(AuthzExplainRequestSchema) {}
export class AuthzExplainResponseDto extends createZodDto(AuthzExplainResponseSchema) {}
export class AuthzSimulateRequestDto extends createZodDto(AuthzSimulateRequestSchema) {}
export class AuthzSimulateResponseDto extends createZodDto(AuthzSimulateResponseSchema) {}
export class TotpEnrollResponseDto extends createZodDto(TotpEnrollResponseSchema) {}
export class TotpVerifyRequestDto extends createZodDto(TotpVerifyRequestSchema) {}
export class StepUpRequestDto extends createZodDto(StepUpRequestSchema) {}
export class SessionSecurityResponseDto extends createZodDto(SessionSecurityResponseSchema) {}
export class SuspendAccountRequestDto extends createZodDto(SuspendAccountRequestSchema) {}
export class SuspendAccountResponseDto extends createZodDto(SuspendAccountResponseSchema) {}
export class UpdateGuardianAssuranceRequestDto extends createZodDto(UpdateGuardianAssuranceRequestSchema) {}
export class GuardianAssuranceResponseDto extends createZodDto(GuardianAssuranceResponseSchema) {}
export class CreateIdentityDocumentRequestDto extends createZodDto(CreateIdentityDocumentRequestSchema) {}
export class IdentityDocumentMaskedDto extends createZodDto(IdentityDocumentMaskedSchema) {}
export class IdentityDocumentFullDto extends createZodDto(IdentityDocumentFullSchema) {}
export class SafeguardingDocViewRequestDto extends createZodDto(SafeguardingDocViewRequestSchema) {}
export class CreateSupportGrantRequestDto extends createZodDto(CreateSupportGrantRequestSchema) {}
export class SupportGrantResponseDto extends createZodDto(SupportGrantResponseSchema) {}
export class SupportGrantListResponseDto extends createZodDto(SupportGrantListResponseSchema) {}
export class AuditChainVerifyResponseDto extends createZodDto(AuditChainVerifyResponseSchema) {}
