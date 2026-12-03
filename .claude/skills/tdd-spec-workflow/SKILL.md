---
name: tdd-spec-workflow
description: >-
  Use when starting any implementation task in MS-00..MS-03 to enforce spec-first
  reading, three-agent separation (tests-first, implementer, cold reviewer),
  and full CI guard verification before handoff.
---

# Spec-Driven TDD & Three-Agent Workflow

## Mandatory Sequence (`ACTIVE-DECISIONS.md` §1)

1. **Read Authority Docs First:**
   - Check `ACTIVE-DECISIONS.md` (highest authority), relevant `docs/` files (e.g., `docs/TADR-13-Offline-and-LAN.md`, `docs/MS-00-SPRINT1-CHECKLIST.md`), and the target `specs/` section.
   - **Never** edit files under `specs/` (they are frozen read-only); record any spec amendment as a dated decision in `docs/`.
   - **Never** access external planning repositories (`PROVENANCE.md` isolation rule).

2. **Tests First (Red Phase):**
   - Write failing unit/integration tests before production code.
   - For DB, RLS, outbox, numbering, or API integration, write tests against a **real PostgreSQL container** via `@pc/testkit` (not mocks that hide RLS or transaction behavior).
   - Use **synthetic data only** (`MS-00..MS-03`).

3. **Implement Minimally (Green Phase):**
   - Implement clean, boundary-respecting code adhering to `@pc/ports`, `@pc/contracts` (Zod), and logical CSS.
   - Keep `drizzle-kit generate` + reviewed SQL migrations; never run `drizzle-kit push`.

4. **Verify Full Gate Suite (Before Handoff):**
   - Run `pnpm typecheck`
   - Run `pnpm lint`
   - Run `pnpm guard:all` (static, boundaries, catalog, i18n, secrets, licenses, OpenAPI, mermaid)
   - Run `pnpm test` (and `pnpm test:integration` for DB/API/worker changes)

5. **Independent Cold Review (Sensitive Domains):**
   - If the diff touches Identity/IAM, Authorization/RLS, Finance/Numbering, Vault/Health/Safeguarding, or AI, invoke an independent review using `cold-security-review` before merging to `main`.

## Mandatory Security Hardening Rules (Zero-Regression Gate)
Every implementer MUST verify these 5 rules before handing off any API, IAM, Authz, DB, or Worker branch:

1. **Zero Fail-Open Stubs:** Unimplemented security controls (`MFA`, `step-up`, `resourceLoader`, `entitlements`) MUST default closed (`false`, `undefined`, or `throw`), never temporary `true` or synthetic timestamps.
2. **Zero Client-Supplied Authz Attributes:** `scopeId`, `creatorId`, `ownerId`, `state`, and `role` MUST be loaded server-side from PostgreSQL under `FORCE RLS`, never read from request body/query or inferred from HTTP method.
3. **Permission-Template Audit Before Route Decoration:** Before adding `@RequirePermission(P)` to any route, inspect every role template in `@pc/authz` holding `P` to prevent unintended grants (e.g., `RT-22`).
4. **Non-Disclosure Matrix on Every `:id` Route (`AZ-11`):** Every ID-addressed endpoint must enforce identical `404` responses across same-tenant out-of-scope resources, cross-tenant IDs, and nonexistent IDs for authorized callers, and `403` for unauthorized callers across both existing and nonexistent IDs (evaluating capability across ALL active assignments, never just the first membership).
5. **Mandatory Adversarial Integration Probes on Real Docker PostgreSQL:** Never hand off a sensitive slice with unit tests alone; verify negative probes (missing MFA/step-up, sibling campus, cross-tenant, `RT-O1`, `SOD-1/3`, kill switches) against real Docker PostgreSQL containers with exact `primaryReasonCode` and HTTP status assertions.
