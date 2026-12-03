# Platform Core — Agent Rules (Antigravity & Shared)

## 1. Authority Hierarchy (Strict Order)
1. `ACTIVE-DECISIONS.md` (single overriding source of truth)
2. `docs/` (accepted TADRs, checklists, and decision supplements)
3. `specs/` (**frozen read-only** — never edit silently; record changes in `docs/`)
4. `.claude/skills/` (project skills — subordinate to `ACTIVE-DECISIONS.md` and `docs/`)

If any skill, template, or external pattern conflicts with `ACTIVE-DECISIONS.md` or `docs/`, `ACTIVE-DECISIONS.md` and `docs/` always win.

## 2. Clean-Room & Data Isolation
- **Strict isolation (`PROVENANCE.md`):** Never access any external planning or research repository. Use only `ACTIVE-DECISIONS.md`, `docs/`, and `specs/`.
- **Synthetic data only (`MS-00..MS-03`):** Zero real PII or production data before `MS-08` and `G1`.

## 3. Three-Agent Separation & Cold Review
Follow tests-first → implementer → independent cold reviewer.
Mandatory independent cold security review is required for any change touching:
**Identity/IAM**, **Authorization/RLS**, **Finance/Numbering**, **Vault/Health/Safeguarding**, or **AI**.

## 4. Hard Architectural Bans (CI-Enforced)
- **No `drizzle-kit push`:** Use `drizzle-kit generate` + explicit reviewed SQL migrations (`RLS`/`FORCE`/grants).
- **No `class-validator` or `class-transformer`:** Validation and OpenAPI generation use Zod + `nestjs-zod` only.
- **No `postgres.js` and no raw `pg` imports outside `packages/db`:** Use `node-postgres` (`pg`) inside `packages/db` only, and access DB through `withTenant(tx)` + `app.require_tenant()`.
- **No `Redis`, `Next.js`, `Prisma`, or `Supabase Auth`:** Single core runs on `PostgreSQL` alone (`pg-boss` for queues/cron); Better Auth is isolated in `core_iam` behind `AuthPort`.
- **Logical CSS only:** Never use `ml-`, `mr-`, `left-`, `right-`, `margin-left`, `margin-right`, `padding-left`, `padding-right`, `text-align: left/right`, or `float: left/right`.
- **Zero CDN URLs in shipped code:** Fonts and static assets are self-hosted (`lan` isolation).
- **No dynamic `import()` of computed paths and no `require()`:** Use build-time typed registries and static ESM imports.

## 5. Project Skills (`.claude/skills/`)
Discovered natively by Claude Code and via `.agents/skills.json` by Antigravity:
- `nestjs-zod-fastify` — NestJS 11 + Fastify 5 + `nestjs-zod` + OpenAPI 3.1 + `@pc/ports`
- `drizzle-postgres-rls` — Drizzle + `pg` + `FORCE RLS` + `outbox_relay` + `pg-boss` + numbering
- `better-auth-core-iam` — Better Auth isolated in `core_iam` behind `AuthPort` + `F1`
- `react-tanstack-rtl` — React 19 + Vite 8 + TanStack Router/Query + Tailwind v4 RTL + offline queue
- `accessibility-wcag-arabic` — WCAG 2.2 AA bilingual (`ar`/`en`) + Radix `DirectionProvider`
- `t108-design-system` — T108 tokens (3 layers, light/dark), Arabic/Latin typography, CMP-01..32, voice & 96-term dictionary
- `playwright-e2e-pdf` — Playwright E2E + Arabic PDF rendering + concurrency (`1` lan / `2` cloud)
- `cold-security-review` — Independent cold review checklist for sensitive domains
- `tdd-spec-workflow` — Spec-driven TDD workflow and verification gates
- `authz-hybrid-engine` — T100 7-step PDP, 267×30 catalog, DEC-026, Why/What-If, route guard
- `iam-bff-audit-chain` — BFF tenant binding, MFA/step-up, GAL-0..3, F1, support access, audit chain

## 6. Verification Commands
Run before completing or merging any task:
- `pnpm typecheck`
- `pnpm lint`
- `pnpm guard:all`
- `pnpm test`
- `pnpm test:integration` (when touching DB, RLS, outbox, numbering, or API integration)
