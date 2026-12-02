import { createZodDto } from 'nestjs-zod';
import {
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
