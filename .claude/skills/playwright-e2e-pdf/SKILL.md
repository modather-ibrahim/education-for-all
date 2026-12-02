---
name: playwright-e2e-pdf
description: >-
  Use when writing or debugging Playwright end-to-end tests, Arabic PDF
  generation in apps/worker, network-isolation checks, or headless browser
  concurrency settings across apps/web and apps/worker.
---

# Playwright E2E + Bilingual Arabic PDF Rendering

## Stack & Scope
- `playwright@^1.65` for `apps/web` E2E verification and `apps/worker` PDF generation (`apps/worker/src/pdf/certificate.ts`).

## Mandatory Rules

1. **Browser Concurrency Limits:**
   - Enforce **`concurrency: 1`** in `lan` (School-in-a-Box) profile to protect local hardware RAM/CPU.
   - Enforce **`concurrency: 2`** in cloud (`cell` / `demo`) profiles.
   - Always close pages/contexts in `try/finally` blocks to prevent Chromium leaks.

2. **Arabic PDF Rendering & Self-Hosted Fonts:**
   - Embed self-hosted fonts (`@fontsource/ibm-plex-sans-arabic`, `@fontsource/noto-naskh-arabic`) directly from workspace packages — **zero CDN calls**.
   - Use logical CSS only (`margin-inline-*`, `padding-inline-*`, `inset-inline-*`, `text-align: start/end`) in PDF HTML templates (`apps/worker/src/pdf/certificate.ts` is explicitly scanned by `static-guards.mjs`).
   - Verify Arabic shaping, mixed Arabic/Latin/number bidirectional rendering (`dir="rtl"`), and print pagination.

3. **Accessible, Locale-Safe Locators:**
   - Prefer `getByRole`, `getByLabel`, and semantic test IDs over fragile CSS/XPath selectors so tests work cleanly in both `ar` and `en`.
   - Never rely on `page.waitForTimeout()`; use deterministic Playwright auto-waiting assertions (`expect(locator).toBeVisible()`, response/event waits).

4. **Network Isolation Verification:**
   - Assert zero outbound requests to external hosts or CDNs during E2E and PDF rendering (mandatory for `MS-00` §4 `lan` isolation).

## Verification
- `pnpm guard:static`
- `pnpm --filter @pc/worker run test`
- `pnpm --filter @pc/web run test`
