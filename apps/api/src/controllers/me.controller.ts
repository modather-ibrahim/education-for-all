import { Controller, Get, Inject } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { AuthenticatedSelfRoute } from '../auth/authz.decorator.js';
import { MeDto } from '../dto.js';
import { TenantContext } from '../infra/tenant-context.js';

const STEP_UP_WINDOW_MS = 15 * 60_000;

@ApiTags('identity')
@ApiCookieAuth()
@Controller({ path: 'me', version: '1' })
export class MeController {
  constructor(@Inject(TenantContext) private readonly tenant: TenantContext) {}

  @Get()
  @AuthenticatedSelfRoute()
  @ZodResponse({ type: MeDto })
  me() {
    const p = this.tenant.principal();
    const stepUpActive = Boolean(p.stepUpVerifiedAt && Date.now() - p.stepUpVerifiedAt.getTime() <= STEP_UP_WINDOW_MS);
    return {
      userId: p.userId,
      email: p.email,
      tenantId: p.tenantId,
      roles: [...p.roles],
      assuranceLevel: p.assuranceLevel,
      hasMfa: p.hasMfa,
      stepUpActive,
    };
  }
}
