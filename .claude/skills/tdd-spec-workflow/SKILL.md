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
