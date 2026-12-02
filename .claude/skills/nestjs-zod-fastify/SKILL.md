---
name: nestjs-zod-fastify
description: >-
  Use when implementing or reviewing NestJS 11 + Fastify 5 API modules, Zod
  contracts, nestjs-zod DTOs, OpenAPI 3.1 generation, nestjs-cls context, or
  port adapters in apps/api and packages/contracts.
---

# NestJS 11 + Fastify 5 + Zod Contracts

## Stack Versions (Exact Workspace Dependencies)
- `@nestjs/common@^11`, `@nestjs/core@^11`, `@nestjs/platform-fastify@^11`, `fastify@^5`
- `nestjs-zod@^5`, `zod@^4`, `nestjs-cls@^6`, `@nestjs/swagger@^11`

## Mandatory Rules

1. **Zod-Only Contracts & DTOs:**
   - Define shared request/response schemas in `@pc/contracts` using Zod.
   - Use `createZodDto` and `ZodValidationPipe` / `ZodSerializerInterceptor` from `nestjs-zod`.
   - **Never** install or import `class-validator` or `class-transformer` (blocked by `static-guards.mjs` and ESLint).

2. **Fastify, Not Express:**
   - Write request/reply handlers, multipart (`@fastify/multipart`), and static serving (`@fastify/static`) using Fastify 5 APIs.
   - Never assume Express middleware (`req.ip` mutations, Express `Request`/`Response` types).

3. **Request & Tenant Context (`nestjs-cls`):**
   - Store request-scoped metadata (actor, tenant ID, correlation ID, locale) in `nestjs-cls`.
   - Never trust client-supplied `tenant_id` headers or body fields over verified session/context.

4. **Ports & Module Boundaries (`dependency-cruiser`):**
   - External infrastructure (auth, storage, search, queue, notifications) must stay behind interfaces in `@pc/ports`.
   - Controllers and domain services must not import raw database drivers (`pg`, `postgres`, `drizzle-orm/node-postgres`).
   - Use build-time typed registries for country/curriculum profiles — **never** dynamic `import()` of computed paths or `require()`.

5. **Flags & Precedence (`@pc/flags-catalog`):**
   - Evaluate flags strictly in precedence order: `country -> curriculum -> tenant -> school`.
   - Enforce `intersection` on allowlists so lower layers never widen country constraints.

6. **OpenAPI 3.1 Sync:**
   - Any contract or controller change must keep `apps/api/openapi.json` up to date.
   - Regenerate with `pnpm --filter @pc/api run openapi:generate` and verify with `pnpm guard:openapi`.

## Verification
- `pnpm --filter @pc/api run typecheck`
- `pnpm guard:boundaries`
- `pnpm guard:openapi`
- `pnpm --filter @pc/api run test`
