import { Controller, Get, Inject } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import type { Database } from '@pc/db';
import { PublicRoute } from '../auth/authz.decorator.js';
import type { ApiConfig } from '../config.js';
import { HealthDto } from '../dto.js';
import { CONFIG, DATABASE } from '../tokens.js';

@ApiTags('ops')
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get()
  @PublicRoute()
  @ZodResponse({ type: HealthDto })
  async health() {
    await this.db.ping();
    return { status: 'ok' as const, profile: this.config.profile, database: 'ok' as const, version: this.config.version };
  }
}
