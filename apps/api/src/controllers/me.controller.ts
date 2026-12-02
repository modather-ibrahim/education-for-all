import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { SessionGuard } from '../auth/session.guard.js';
import { MeDto } from '../dto.js';
import { TenantContext } from '../infra/tenant-context.js';

@ApiTags('identity')
@ApiCookieAuth()
@UseGuards(SessionGuard)
@Controller({ path: 'me', version: '1' })
export class MeController {
  constructor(@Inject(TenantContext) private readonly tenant: TenantContext) {}

  @Get()
  @ZodResponse({ type: MeDto })
  me() {
    const p = this.tenant.principal();
    return { userId: p.userId, email: p.email, tenantId: p.tenantId, roles: [...p.roles] };
  }
}
