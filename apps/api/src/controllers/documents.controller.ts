import { Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import { ApiCookieAuth, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { ZodResponse } from 'nestjs-zod';
import { sql } from '@pc/db';
import { newId, storageKeys, type StoragePort } from '@pc/ports';
import { RequirePermission } from '../auth/authz.decorator.js';
import { CertificateRequestDto, DocumentStatusDto } from '../dto.js';
import { TenantContext } from '../infra/tenant-context.js';
import { STORAGE_PORT } from '../tokens.js';

@ApiTags('documents')
@ApiCookieAuth()
@Controller({ path: 'documents', version: '1' })
export class DocumentsController {
  constructor(
    @Inject(TenantContext) private readonly tenant: TenantContext,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  /** Queues a synthetic Arabic certificate: audit + outbox in one transaction; the worker renders it. */
  @Post('certificates')
  @RequirePermission('reports.export.export')
  @HttpCode(202)
  @ZodResponse({ status: 202, type: DocumentStatusDto })
  async requestCertificate(@Body() body: CertificateRequestDto) {
    const { userId, memberships } = this.tenant.principal();
    const schoolId = memberships.find((m) => typeof m.schoolId === 'string' && m.schoolId.length > 0)?.schoolId ?? null;
    const id = newId();
    const auditData = JSON.stringify({ schoolId, state: 'published' });
    await this.tenant.transaction(async (tx, scope) => {
      await tx.execute(sql`insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
        values ((select app.require_tenant()), ${newId()}, ${userId}, 'document.certificate.requested', ${id}, ${auditData}::jsonb)`);
      scope.emit({ topic: 'document.certificate.requested', aggregateType: 'document', aggregateId: id, payload: { documentId: id, ...body } });
    });
    return { id, status: 'queued' as const };
  }

  @Get(':id')
  @RequirePermission('academic.report_card.view', { resourceLoader: 'document', resourceIdParam: 'id' })
  @ZodResponse({ type: DocumentStatusDto })
  async status(@Param('id', new ParseUUIDPipe()) id: string) {
    const bytes = await this.storage.get(this.tenant.principal().tenantId, storageKeys.document(id));
    return bytes ? { id, status: 'ready' as const, sizeBytes: bytes.byteLength } : { id, status: 'queued' as const };
  }

  @Get(':id/content')
  @RequirePermission('academic.report_card.view', { resourceLoader: 'document', resourceIdParam: 'id' })
  @ApiProduces('application/pdf')
  async content(@Param('id', new ParseUUIDPipe()) id: string, @Res() reply: FastifyReply) {
    const bytes = await this.storage.get(this.tenant.principal().tenantId, storageKeys.document(id));
    if (!bytes) throw new NotFoundException('resource.not_found');
    return reply.header('content-type', 'application/pdf').header('content-disposition', `inline; filename="${id}.pdf"`).send(Buffer.from(bytes));
  }
}
