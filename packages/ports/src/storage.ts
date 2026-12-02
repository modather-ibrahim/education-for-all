import type { TenantId } from './ids.js';

export interface StoredObject {
  readonly key: string;
  readonly size: number;
  readonly sha256: string;
  readonly contentType: string;
}

/** Object storage port (S3-compatible in cells, local disk in `lan`). Keys are always tenant-scoped. */
export interface StoragePort {
  put(tenantId: TenantId, key: string, body: AsyncIterable<Uint8Array> | Uint8Array, contentType: string): Promise<StoredObject>;
  get(tenantId: TenantId, key: string): Promise<Uint8Array | null>;
}

/** Storage key conventions shared by the API and the workers. */
export const storageKeys = {
  upload: (id: string): string => `uploads/${id}`,
  document: (id: string): string => `documents/${id}.pdf`,
} as const;
