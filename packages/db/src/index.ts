// Public surface of @pc/db. Application code reaches tenant data ONLY through `withTenant`.
// No pool, client or untenanted drizzle instance is exported from here.
export { createDatabase, type Database, type DatabaseOptions, type OutboxEvent, type TenantScope, type TenantTx } from './client.js';
export { nextDocumentNumber, type CounterKey } from './numbering.js';
export { runOperation, payloadHash, canonicalJson, type OperationInput, type OperationOutcome } from './operations.js';
export { TenantContextError, OperationConflictError, isTenantContextError, sqlState, TENANT_CONTEXT_MISSING, APPEND_ONLY_VIOLATION } from './errors.js';
export { OutboxRelay, type OutboxRelayOptions, type RelayedEvent, type RelayRoute } from './relay/outbox-relay.js';
export { verifyAuditChain, computeAuditRowHash, type AuditChainVerificationResult, type AuditChainRowInput } from './audit-chain.js';
export * as tables from './schema/index.js';
/** Query-building helper re-exported so apps share this package's drizzle instance (no direct driver access). */
export { sql } from 'drizzle-orm';
