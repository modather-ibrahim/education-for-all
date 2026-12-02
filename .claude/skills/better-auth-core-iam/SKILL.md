---
name: better-auth-core-iam
description: >-
  Use when implementing or reviewing authentication, sessions, Better Auth
  integration, core_iam database schema, AuthPort adapters, or cross-branch
  identity access (F1) in packages/ports, packages/db, and apps/api.
---

# Better Auth Isolated Behind AuthPort (`core_iam`)

## Stack & Isolation Boundary
- `better-auth@^1.7` lives strictly behind the `AuthPort` interface in `@pc/ports` (`packages/ports/src/auth.ts`) and `@pc/db/iam`.
- **Nothing outside the auth adapter** may import `better-auth` directly.

## Mandatory Rules

1. **Schema Split (`core_iam` vs Core RLS Tables):**
   - Place Better Auth identity/session tables in the dedicated `core_iam` schema, excluded from `FORCE ROW LEVEL SECURITY` so a parent or staff identity can belong to multiple schools/tenants.
   - Keep tenant memberships `(tenant_id, role, branch_scope)` inside core `public` tables enforced by `FORCE ROW LEVEL SECURITY` and `withTenant()`.
   - `auth_role` accesses `core_iam` with least-privilege grants; core application tables remain protected by `app_role` + RLS.

2. **Default Built-In Provider (`TADR-11`):**
   - The built-in credential provider (password + optional TOTP for `lan` and `demo`) is the default implementation behind `AuthPort`.
   - External SSO providers are cloud-only adapters wired via deployment profile (`cell`), never hardwired into core business logic.

3. **Re-Evaluation & Branch Safeguarding (`F1` & `TADR-13`):**
   - Identity documents are **branch-scoped by default**.
   - Cross-branch access by a safeguarding officer requires step-up verification, an explicit reason, and an immutable audit log entry.
   - Replayed offline operations must be authorized against the **current** session and permissions at replay time, never capture-time privileges.

4. **Mandatory Cold Review:**
   - Every change touching authentication, session resolution, `core_iam`, or `AuthPort` requires independent cold security review (`cold-security-review` skill) before merging to `main`.

## Verification
- `pnpm guard:boundaries`
- `pnpm --filter @pc/api run test:integration`
- `pnpm guard:secrets`
