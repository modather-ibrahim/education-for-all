import type { TenantId } from './ids.js';

export interface SearchHit {
  readonly id: string;
  readonly score: number;
}

/** Search port (TADR-05). MS-00 ships the PostgreSQL trigram adapter only; OpenSearch is a later adapter. */
export interface SearchPort {
  searchSchools(tenantId: TenantId, query: string, limit: number): Promise<SearchHit[]>;
}
