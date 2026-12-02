import { sql, runOperation } from '@pc/db';
import { BadRequestException, Body, Controller, Get, Headers, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { catalogKeys } from '@pc/flags-catalog';
import { effectiveSettings, isCountryCode, isCurriculumCode } from '@pc/profiles';
import { isUuid, newId } from '@pc/ports';
import { RequirePermission } from '../auth/authz.decorator.js';
import { AuthzGuard } from '../auth/authz.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { CreateSchoolDto, EffectiveSettingsDto, SchoolDto } from '../dto.js';
import { TenantContext } from '../infra/tenant-context.js';

@ApiTags('schools')
@ApiCookieAuth()
@UseGuards(SessionGuard, AuthzGuard)
@Controller({ path: 'schools', version: '1' })
export class SchoolsController {
  constructor(@Inject(TenantContext) private readonly tenant: TenantContext) {}

  /** State-changing command: `Idempotency-Key` (a client UUIDv7) is mandatory and bound to the payload (T110 §4.1). */
  @Post()
  @RequirePermission('tenancy.structure.create')
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'Client-generated UUIDv7 operation id' })
  @ZodResponse({ status: 201, type: SchoolDto })
  async create(@Body() body: CreateSchoolDto, @Headers('idempotency-key') operationId?: string) {
    if (!operationId || !isUuid(operationId)) throw new BadRequestException('request.invalid');
    const { userId } = this.tenant.principal();
    return this.tenant.transaction(async (tx, scope) => {
      const country = (await tx.execute<{ country_profile: string }>(sql`select country_profile from core_tenancy.tenants`)).rows[0]?.country_profile;
      if (!country || !isCountryCode(country) || !isCurriculumCode(body.curriculumProfile)) throw new BadRequestException('request.invalid');
      effectiveSettings({ country, curriculum: body.curriculumProfile }, ['curriculum.profile']); // throws if not permitted
      const outcome = await runOperation(tx, { operationId, kind: 'school.create', actor: userId, payload: body }, async () => {
        const id = newId();
        await tx.execute(sql`insert into core_tenancy.schools (tenant_id, id, name_ar, name_en, curriculum_profile, created_by)
          values ((select app.require_tenant()), ${id}, ${body.nameAr}, ${body.nameEn}, ${body.curriculumProfile}, ${userId})`);
        scope.emit({ topic: 'school.created', aggregateType: 'school', aggregateId: id, payload: { curriculumProfile: body.curriculumProfile }, operationId });
        return { id, nameAr: body.nameAr, nameEn: body.nameEn, curriculumProfile: body.curriculumProfile };
      });
      return { ...outcome.result, replayed: outcome.replayed };
    });
  }

  /** Effective settings with their reasons (the "why?" view, T139 §1.1). */
  @Get(':id/settings/effective')
  @RequirePermission('config.settings.view')
  @ApiQuery({ name: 'keys', required: false, description: 'Comma-separated keys; all catalog keys when omitted' })
  @ZodResponse({ type: EffectiveSettingsDto })
  async effective(@Param('id', new ParseUUIDPipe()) schoolId: string, @Query('keys') keys?: string) {
    return this.tenant.transaction(async (tx) => {
      const country = (await tx.execute<{ country_profile: string }>(sql`select country_profile from core_tenancy.tenants`)).rows[0]?.country_profile;
      const school = (await tx.execute<{ curriculum_profile: string }>(sql`select curriculum_profile from core_tenancy.schools where id = ${schoolId}`)).rows[0];
      if (!school || !country || !isCountryCode(country) || !isCurriculumCode(school.curriculum_profile)) throw new NotFoundException('resource.not_found');
      const rows = (await tx.execute<{ layer: 'tenant' | 'school'; key: string; value: unknown }>(sql`
        select layer, key, value from core_config.settings where layer = 'tenant' or (layer = 'school' and school_id = ${schoolId})`)).rows;
      const pick = (layer: 'tenant' | 'school') => Object.fromEntries(rows.filter((r) => r.layer === layer).map((r) => [r.key, r.value]));
      const requested = keys ? keys.split(',').map((k) => k.trim()).filter(Boolean) : [...catalogKeys()];
      const resolved = effectiveSettings({ country, curriculum: school.curriculum_profile, tenant: pick('tenant'), school: pick('school') }, requested);
      return {
        schoolId,
        country,
        curriculum: school.curriculum_profile,
        settings: [...resolved.values()].map((r) => ({ ...r, trace: r.trace.map((s) => ({ ...s, excluded: s.excluded ? s.excluded.map(String) : undefined })) })),
      };
    });
  }
}
