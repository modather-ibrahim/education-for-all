import { createZodDto } from 'nestjs-zod';
import {
  AuthzExplainRequestSchema,
  AuthzExplainResponseSchema,
  AuthzSimulateRequestSchema,
  AuthzSimulateResponseSchema,
  CertificateRequestSchema,
  CreateSchoolSchema,
  DocumentStatusSchema,
  EffectiveSettingsSchema,
  FileUploadedSchema,
  HealthSchema,
  MeSchema,
  ProblemSchema,
  SchoolSchema,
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
