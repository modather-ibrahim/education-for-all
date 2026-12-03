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
  readonly creatorId?: string;
  readonly ownerId?: string;
  readonly state?: LoadedResourceState;
}

const VALID_STATES = new Set<LoadedResourceState>(['draft', 'published', 'approved', 'closed']);

/**
 * Server-side resource metadata loader (`R1` / `R2`): loads canonical scope (`campusId`),
 * creator (`creatorId`), and lifecycle state from PostgreSQL under tenant RLS.
 * Client request bodies/queries MUST NOT supply authorization attributes.
 */
@Injectable()
export class ResourcePolicyLoader {
  constructor(@Inject(TenantContext) private readonly tenant: TenantContext) {}

  async load(kind: ResourceLoaderKind, id: string): Promise<LoadedResourceMetadata> {
    if (!isUuid(id)) return { exists: false };

    return this.tenant.transaction(async (tx) => {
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
