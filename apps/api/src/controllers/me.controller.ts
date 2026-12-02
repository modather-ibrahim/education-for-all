import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { AuthenticatedSelfRoute } from '../auth/authz.decorator.js';
import { AuthzGuard } from '../auth/authz.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { MeDto } from '../dto.js';
import { TenantContext } from '../infra/tenant-context.js';

@ApiTags('identity')
@ApiCookieAuth()
@UseGuards(SessionGuard, AuthzGuard)
@Controller({ path: 'me', version: '1' })
export class MeController {
  constructor(@Inject(TenantContext) private readonly tenant: TenantContext) {}

  @Get()
  @AuthenticatedSelfRoute()
  @ZodResponse({ type: MeDto })
  me() {
    const p = this.tenant.principal();
    return { userId: p.userId, email: p.email, tenantId: p.tenantId, roles: [...p.roles] };
  }
}
