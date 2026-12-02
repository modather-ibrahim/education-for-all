---
name: cold-security-review
description: >-
  Use when conducting an independent cold review of any change touching Identity/IAM,
  Authorization/RLS, Finance/Numbering, Vault/Health/Safeguarding, AI, Flags
  precedence, or Offline/LAN security before merging to main.
---

# Independent Cold Security Review Checklist

## Mandatory Trigger (`MS-00-SPRINT1-CHECKLIST.md` §5)
Required for every PR/diff touching: **Identity/IAM**, **Authorization/RLS**, **Finance/Numbering**, **Vault/Health/Safeguarding**, or **AI**.

## Differential Review Checklist

1. **RLS & Tenancy Fail-Closed Verification:**
   - Every table with `tenant_id` has `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`.
   - `app_role` and `outbox_relay` do **not** have `BYPASSRLS`; `migrator_role` owns tables; `core_iam` alone is outside `FORCE RLS`.
   - `withTenant()` calls `app.require_tenant()` explicitly right after `set_config`, AND RLS policies enforce it (including empty-table rejection tests, pool-leakage tests, and cross-tenant negative tests).

2. **Outbox & Queue Integrity (No Double-Publish):**
   - App transactions write domain rows + `outbox` only; never enqueue the same event directly to `pg-boss`.
   - Only `outbox_relay` reads `outbox` (via `relay_all` policy) and updates `outbox_deliveries` + `pg-boss` in one Drizzle transaction using `node-postgres` (`pg`).

3. **Flags Catalog Precedence & Narrowing:**
   - Explicit precedence: `country -> curriculum -> tenant -> school`.
   - Allowlists use `intersection` so lower layers can narrow but **never widen** country rules.

4. **Offline, LAN & Certificate Hardening (`TADR-13`):**
   - Offline queue enforces `(tenant_id, operation_id)` + `payload_hash` and re-evaluates authorization at replay time.
   - 72-hour window applies to **hybrid browser queue only** (never rejects valid `lan` server records on delayed hotspot sync).
   - Local HTTPS uses an Intermediate CA with `nameConstraints` restricted to `school.local` + `school.local` SAN + root fingerprint in Ed25519-signed license.
   - `Recovery Key` is handed over in a sealed envelope and handoff is audited **without storing the key**.
   - Sync outbound carries only approved grades/certificates, attendance, fee balances/receipts — never Vault or Health data; `sync.reverse_path` remains `off`.

5. **Clean-Room, PII & Static Hygiene:**
   - Zero real PII in `MS-00..MS-03`; zero secrets/tokens; run `pnpm guard:all` and SonarQube analysis if connected.
   - Output verdict clearly as **PASS** or **BLOCKED** with exact `file:line` findings.
