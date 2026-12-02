---
name: iam-bff-audit-chain
description: >-
  Use when implementing or reviewing MS-01 tenant onboarding, BFF session and
  subdomain tenant resolution, MFA/step-up, next-request revocation, GAL-0..3,
  F1 branch-scoped identity documents, support access, or append-only audit chains.
---

# IAM, BFF Tenant Binding, Safeguarding `F1` & Audit Chain

## Scope (`MS-01`: `FS-TEN-01`, `FS-IAM-01..03`, `FS-TRU-06`, `F1`)

1. **BFF Tenant Binding & Sign-Up Hardening:**
   - Outside `lan`, resolve active tenant from verified BFF session / subdomain, never trusting raw `x-tenant-id` headers over membership.
   - Disable self-service `/sign-up` natively and case-insensitively across path variants in `BetterAuthAdapter`.

2. **MFA, Step-Up & Idle Session Limits (`T100` §2.2–§2.5):**
   - Enforce MFA (`NFR-SEC-02`) for admin, finance, safeguarding, clinic, DPO, and tech roles (`RT-01..04`, `RT-13`, `RT-14`, `RT-16..18`, `RT-21`).
   - Enforce 15-minute step-up (`auth.step_up.window`) before bulk export, role/deny changes, financial approvals, Vault reads, full ID view, API client keys, or primary channel change.
   - Idle timeouts: `30m` max for sensitive roles, `8h` max otherwise.

3. **Next-Request Revocation (`AC-004`) & `GAL-0..3`:**
   - Account suspension, membership removal, credential change, or role suspension invalidates access on the very next HTTP/worker request across all channels.
   - Enforce guardian assurance `GAL-0..3` via market compliance rules (`trust.guardian.assurance.<operation>`).

4. **Branch-Scoped Identity (`F1`) & Support Access (`FS-TRU-06`):**
   - Identity documents are branch-scoped (`C`) by default; cross-branch safeguarding requires step-up auth, written reason, and immutable audit entry.
   - Support access requires school admin approval, scoped modules/records, `<= 72h` expiry, visible school log, and **zero Vault access**.

5. **Tamper-Evident Audit Chain:**
   - Append-only audit events chained via `prev_hash` (`SHA-256`) with zero PII in operational logs (`NFR-AUD-01..06`).
