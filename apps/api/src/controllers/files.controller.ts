import { Controller, Inject, Post, Req, UnprocessableEntityException, UseGuards } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { ZodResponse } from 'nestjs-zod';
import { sql } from '@pc/db';
import { newId, storageKeys, type StoragePort } from '@pc/ports';
import { RequirePermission } from '../auth/authz.decorator.js';
import { AuthzGuard } from '../auth/authz.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { FileUploadedDto } from '../dto.js';
import { TenantContext } from '../infra/tenant-context.js';
import { STORAGE_PORT } from '../tokens.js';

@ApiTags('files')
@ApiCookieAuth()
@UseGuards(SessionGuard, AuthzGuard)
@Controller({ path: 'files', version: '1' })
export class FilesController {
  constructor(
    @Inject(TenantContext) private readonly tenant: TenantContext,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  /**
   * Streams one multipart file (@fastify/multipart) to storage, hashing it on the way, THEN records the
   * audit row and the outbox event in one short tenant transaction (the upload never holds a transaction open).
   */
  @Post()
  @RequirePermission('tenancy.person.edit')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', contentMediaType: 'application/octet-stream' } as Record<string, unknown> },
    },
  })
  @ZodResponse({ status: 201, type: FileUploadedDto })
  async upload(@Req() req: FastifyRequest) {
    const part = await req.file();
    if (!part) throw new UnprocessableEntityException('files.missing');
    const { tenantId, userId } = this.tenant.principal();
    const id = newId();
    const stored = await this.storage.put(tenantId, storageKeys.upload(id), part.file, part.mimetype);
    if (part.file.truncated) throw Object.assign(new Error('file too large'), { code: 'FST_REQ_FILE_TOO_LARGE' });
    const result = { id, filename: part.filename, contentType: part.mimetype, size: stored.size, sha256: stored.sha256 };
    await this.tenant.transaction(async (tx, scope) => {
      await tx.execute(sql`insert into core_audit.audit_log (tenant_id, id, actor, action, subject, data)
        values ((select app.require_tenant()), ${newId()}, ${userId}, 'file.uploaded', ${id}, ${JSON.stringify({ size: stored.size, sha256: stored.sha256 })}::jsonb)`);
      scope.emit({ topic: 'file.uploaded', aggregateType: 'file', aggregateId: id, payload: { size: stored.size, sha256: stored.sha256 } });
    });
    return result;
  }
}
