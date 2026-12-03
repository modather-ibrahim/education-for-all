import { Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { sql } from '@pc/db';
import { newId } from '@pc/ports';
import { RequirePermission } from '../auth/authz.decorator.js';
import {
  blindIndexValue,
  decryptSensitiveString,
  encryptSensitiveString,
  maskIdentityNumber,
} from '../auth/totp.js';
import type { ApiConfig } from '../config.js';
import {
  CreateIdentityDocumentRequestDto,
  IdentityDocumentFullDto,
  IdentityDocumentMaskedDto,
  SafeguardingDocViewRequestDto,
} from '../dto.js';
import { TenantContext } from '../infra/tenant-context.js';
import { CONFIG } from '../tokens.js';

@ApiTags('identity-documents')
@ApiCookieAuth()
@Controller({ path: 'identity-documents', version: '1' })
export class IdentityDocumentsController {
  constructor(
    @Inject(TenantContext) private readonly tenant: TenantContext,
    @Inject(CONFIG) private readonly config: ApiConfig,
  ) {}

  @Post()
  @RequirePermission('tenancy.identity_document.manage', { scopeParam: 'schoolId' })
  @HttpCode(201)
  @ZodResponse({ status: 201, type: IdentityDocumentMaskedDto })
  async create(@Body() body: CreateIdentityDocumentRequestDto) {
    const p = this.tenant.principal();
    const schoolId = body.schoolId ?? p.memberships.find((m) => m.schoolId)?.schoolId ?? null;
    if (body.schoolId && !p.tenantSchoolIds.includes(body.schoolId)) {
      throw new NotFoundException('resource.not_found');
    }

    const id = newId();
    const masked = maskIdentityNumber(body.number);
    const ciphertext = encryptSensitiveString(
      body.number,
      this.config.authSecret,
      'pc:tenancy:identity_doc:aes-256-gcm:v1',
      p.tenantId,
    );
    const blindIdx = blindIndexValue(body.number, this.config.authSecret, p.tenantId);

    await this.tenant.transaction(async (tx) => {
      await tx.execute(sql`
        insert into core_tenancy.identity_documents
          (tenant_id, id, person_id, owner_user_id, school_id, doc_type, number_masked, number_ciphertext, number_blind_index, created_by)
        values
          ((select app.require_tenant()), ${id}, ${body.personId}, ${body.ownerUserId ?? null}, ${schoolId},
           ${body.docType}, ${masked}, ${ciphertext}, ${blindIdx}, ${p.userId})
      `);
      const auditData = JSON.stringify({ docType: body.docType, schoolId });
      await tx.execute(sql`
        insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
        values ((select app.require_tenant()), ${newId()}, ${p.userId}, 'identity_document.created', ${id}, ${auditData}::jsonb)
      `);
    });

    return {
      id,
      personId: body.personId,
      schoolId,
      docType: body.docType,
      numberMasked: masked,
    };
  }

  @Get(':id')
  @RequirePermission('tenancy.identity_document.view_masked', {
    resourceLoader: 'identity_document',
    resourceIdParam: 'id',
  })
  @ZodResponse({ type: IdentityDocumentMaskedDto })
  async getMasked(@Param('id', new ParseUUIDPipe()) id: string) {
    const p = this.tenant.principal();
    const row = await this.tenant.transaction(async (tx) => {
      const r = (
        await tx.execute<{
          id: string;
          person_id: string;
          school_id: string | null;
          doc_type: 'national_id' | 'passport' | 'residency_permit';
          number_masked: string;
        }>(sql`
          select id, person_id, school_id, doc_type, number_masked
          from core_tenancy.identity_documents
          where id = ${id}
        `)
      ).rows[0];
      if (!r) throw new NotFoundException('resource.not_found');

      await tx.execute(sql`
        insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
        values ((select app.require_tenant()), ${newId()}, ${p.userId}, 'identity_document.masked_viewed', ${id}, '{}'::jsonb)
      `);
      return r;
    });

    return {
      id: row.id,
      personId: row.person_id,
      schoolId: row.school_id,
      docType: row.doc_type,
      numberMasked: row.number_masked,
    };
  }

  @Post(':id/view-full')
  @RequirePermission('tenancy.identity_document.view_full', {
    resourceLoader: 'identity_document',
    resourceIdParam: 'id',
  })
  @HttpCode(200)
  @ZodResponse({ status: 200, type: IdentityDocumentFullDto })
  async viewFull(@Param('id', new ParseUUIDPipe()) id: string) {
    const p = this.tenant.principal();
    const row = await this.tenant.transaction(async (tx) => {
      const r = (
        await tx.execute<{
          id: string;
          person_id: string;
          school_id: string | null;
          doc_type: 'national_id' | 'passport' | 'residency_permit';
          number_masked: string;
          number_ciphertext: string;
        }>(sql`
          select id, person_id, school_id, doc_type, number_masked, number_ciphertext
          from core_tenancy.identity_documents
          where id = ${id}
        `)
      ).rows[0];
      if (!r) throw new NotFoundException('resource.not_found');

      await tx.execute(sql`
        insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
        values ((select app.require_tenant()), ${newId()}, ${p.userId}, 'identity_document.full_viewed', ${id}, '{}'::jsonb)
      `);
      return r;
    });

    return {
      id: row.id,
      personId: row.person_id,
      schoolId: row.school_id,
      docType: row.doc_type,
      numberMasked: row.number_masked,
      numberPlaintext: decryptSensitiveString(
        row.number_ciphertext,
        this.config.authSecret,
        'pc:tenancy:identity_doc:aes-256-gcm:v1',
        p.tenantId,
      ),
    };
  }

  /** F1: Cross-branch Safeguarding Lead (RT-13) access requiring MFA + Step-Up + written reason + audit entry. */
  @Post(':id/safeguarding-view')
  @RequirePermission('tenancy.identity_document.view_full', {
    resourceLoader: 'identity_document',
    resourceIdParam: 'id',
    allowCrossBranchSafeguarding: true,
    purposeBodyField: 'reason',
  })
  @HttpCode(200)
  @ZodResponse({ status: 200, type: IdentityDocumentFullDto })
  async safeguardingView(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: SafeguardingDocViewRequestDto) {
    const p = this.tenant.principal();
    const row = await this.tenant.transaction(async (tx) => {
      const r = (
        await tx.execute<{
          id: string;
          person_id: string;
          school_id: string | null;
          doc_type: 'national_id' | 'passport' | 'residency_permit';
          number_masked: string;
          number_ciphertext: string;
        }>(sql`
          select id, person_id, school_id, doc_type, number_masked, number_ciphertext
          from core_tenancy.identity_documents
          where id = ${id}
        `)
      ).rows[0];
      if (!r) throw new NotFoundException('resource.not_found');

      const auditData = JSON.stringify({ reason: body.reason, sourceSchoolId: r.school_id });
      await tx.execute(sql`
        insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
        values ((select app.require_tenant()), ${newId()}, ${p.userId},
                'identity_document.safeguarding.cross_branch_viewed', ${id}, ${auditData}::jsonb)
      `);
      return r;
    });

    return {
      id: row.id,
      personId: row.person_id,
      schoolId: row.school_id,
      docType: row.doc_type,
      numberMasked: row.number_masked,
      numberPlaintext: decryptSensitiveString(
        row.number_ciphertext,
        this.config.authSecret,
        'pc:tenancy:identity_doc:aes-256-gcm:v1',
        p.tenantId,
      ),
    };
  }
}
