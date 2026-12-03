import { Inject, Injectable } from '@nestjs/common';
import { sql } from '@pc/db';
import { isUuid } from '@pc/ports';
import { TenantContext } from '../infra/tenant-context.js';
import type { ResourceLoaderKind } from './authz.decorator.js';

export type LoadedResourceState = 'draft' | 'published' | 'approved' | 'closed';

export interface LoadedResourceMetadata {
  readonly exists: boolean;
  readonly id?: string;
  readonly campusId?: string;
  readonly campusIds?: readonly string[];
  readonly creatorId?: string;
  readonly ownerId?: string;
  readonly state?: LoadedResourceState;
}

const VALID_STATES = new Set<LoadedResourceState>(['draft', 'published', 'approved', 'closed']);

/**
 * Server-side resource metadata loader (`R1` / `R2` / `F1`): loads canonical scope (`campusId`),
 * creator (`creatorId`), owner, and lifecycle state from PostgreSQL under tenant RLS.
 */
@Injectable()
export class ResourcePolicyLoader {
  constructor(@Inject(TenantContext) private readonly tenant: TenantContext) {}

  async load(kind: ResourceLoaderKind, id: string): Promise<LoadedResourceMetadata> {
    if (kind !== 'user' && !isUuid(id)) return { exists: false };

    return this.tenant.transaction(async (tx) => {
      if (kind === 'user') {
        const rows = (
          await tx.execute<{ school_id: string | null }>(
            sql`select school_id from core_tenancy.memberships
                where user_id = ${id} and status = 'active'
                order by id asc`,
          )
        ).rows;
        if (rows.length === 0) return { exists: false };
        const campusIds = [...new Set(rows.map((r) => r.school_id ?? '__UNSCOPED_RESOURCE__'))];
        const firstSchool = rows.find((r) => typeof r.school_id === 'string' && r.school_id.length > 0)?.school_id ?? undefined;
        return {
          exists: true,
          id,
          campusId: firstSchool,
          campusIds,
        };
      }

      if (kind === 'school') {
        const row = (
          await tx.execute<{ id: string; created_by: string | null }>(
            sql`select id, created_by from core_tenancy.schools where id = ${id}`,
          )
        ).rows[0];
        if (!row) return { exists: false };
        return {
          exists: true,
          id: row.id,
          campusId: row.id,
          creatorId: row.created_by ?? undefined,
        };
      }

      if (kind === 'identity_document') {
        const row = (
          await tx.execute<{ id: string; school_id: string | null; owner_user_id: string | null; person_id: string; created_by: string }>(
            sql`select id, school_id, owner_user_id, person_id, created_by from core_tenancy.identity_documents where id = ${id}`,
          )
        ).rows[0];
        if (!row) return { exists: false };
        return {
          exists: true,
          id: row.id,
          campusId: row.school_id ?? undefined,
          ownerId: row.owner_user_id ?? row.person_id,
          creatorId: row.created_by,
        };
      }

      if (kind === 'support_grant') {
        const row = (
          await tx.execute<{ id: string; created_by: string }>(
            sql`select id, created_by from core_tenancy.support_access_grants where id = ${id}`,
          )
        ).rows[0];
        if (!row) return { exists: false };
        return {
          exists: true,
          id: row.id,
          creatorId: row.created_by,
        };
      }

      const row = (
        await tx.execute<{ actor: string; data: unknown }>(
          sql`select actor, data from core_audit.audit_log
              where action = 'document.certificate.requested' and subject = ${id}
              order by id desc limit 1`,
        )
      ).rows[0];
      if (!row) return { exists: false };

      const payload = (typeof row.data === 'object' && row.data !== null ? row.data : {}) as Record<string, unknown>;
      const campusId = typeof payload['schoolId'] === 'string' && payload['schoolId'].length > 0 ? payload['schoolId'] : undefined;
      const rawState = payload['state'];
      const state: LoadedResourceState =
        typeof rawState === 'string' && VALID_STATES.has(rawState as LoadedResourceState)
          ? (rawState as LoadedResourceState)
          : 'published';

      return {
        exists: true,
        id,
        campusId,
        creatorId: row.actor,
        state,
      };
    });
  }
}
