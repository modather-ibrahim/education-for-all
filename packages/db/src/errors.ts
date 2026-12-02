/** SQLSTATE raised by app.require_tenant() when the tenant context is missing. */
export const TENANT_CONTEXT_MISSING = 'PT401';
/** SQLSTATE raised by app.forbid_mutation() on append-only tables. */
export const APPEND_ONLY_VIOLATION = 'PT409';

export class TenantContextError extends Error {
  readonly code = TENANT_CONTEXT_MISSING;
  constructor(message = 'tenant context is not set', options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'TenantContextError';
  }
}

/** Same operation id replayed with a different payload (TADR-13 §2.3). */
export class OperationConflictError extends Error {
  readonly code = 'operation_payload_mismatch';
  constructor(readonly operationId: string) {
    super(`operation ${operationId} was already applied with a different payload`);
    this.name = 'OperationConflictError';
  }
}

export function sqlState(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    if (typeof current === 'object' && current !== null && 'code' in current) {
      const code = (current as { code?: unknown }).code;
      if (typeof code === 'string' && code.length === 5) return code;
    }
    current = typeof current === 'object' && current !== null && 'cause' in current ? (current as { cause?: unknown }).cause : undefined;
  }
  return undefined;
}

export function isTenantContextError(error: unknown): boolean {
  return error instanceof TenantContextError || sqlState(error) === TENANT_CONTEXT_MISSING;
}
