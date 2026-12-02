---
name: react-tanstack-rtl
description: >-
  Use when building or reviewing React 19 UI components, Vite 8 views, TanStack
  Router/Query hooks, Tailwind v4 logical CSS, bilingual i18n keys, or offline
  IndexedDB queues in apps/web, packages/ui, and packages/i18n.
---

# React 19 + TanStack + Tailwind v4 + Logical RTL

## Stack Versions
- `react@^19`, `vite@^8`, `@tanstack/react-router@^1`, `@tanstack/react-query@^5`
- `tailwindcss@^4`, `@radix-ui/react-direction`
- Self-hosted fonts: `@fontsource/ibm-plex-sans-arabic`, `@fontsource/noto-naskh-arabic`

## Mandatory Rules

1. **React 19 + Vite + TanStack Patterns (Never Next.js):**
   - Use TanStack Router loaders and TanStack Query for server state and caching.
   - Avoid `useEffect` for data fetching or derived state; compute derived values during render.
   - Never assume Next.js Server Actions, `next/*` imports, or RSC conventions.

2. **Strict Logical CSS Only (RTL/LTR Parity):**
   - **Forbidden classes/properties:** `ml-*`, `mr-*`, `pl-*`, `pr-*`, `left-*`, `right-*`, `text-left`, `text-right`, `float-left`, `float-right`, `margin-left`, `margin-right`, `padding-left`, `padding-right`, `border-left`, `border-right` (enforced by `eslint-plugin-logical` and `static-guards.mjs`).
   - **Required logical equivalents:** `ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`, `text-end`, `margin-inline-*`, `padding-inline-*`, `inset-inline-*`, `border-inline-*`.

3. **Bilingual Parity (`DEC-053` & `packages/i18n`):**
   - Arabic and English are co-equal first-class locales with separate voice/copy rules.
   - Every UI string belongs in `packages/i18n` golden files (`ar.json` / `en.json`), validated by `pnpm guard:i18n`.

4. **Self-Hosted Assets Only (`lan` Isolation):**
   - **Zero external CDN links** in CSS, HTML, or TSX (fonts and icons must be bundled locally).

5. **Offline Hybrid Browser Queue Hygiene (`TADR-13`):**
   - Store offline mutations in `IndexedDB` encrypted per local profile via `WebCrypto` (family-device isolation).
   - Call `navigator.storage.persist()` and display a sync warning after 24 hours without sync.
   - Enforce the 72-hour replay window on hybrid browser queues only (LAN server records remain valid regardless of hotspot delay).
   - Never silently discard conflicted/rejected operations; surface them in the conflicts inbox.

## Verification
- `pnpm lint` (runs `logical/no-physical-classes`)
- `pnpm guard:static`
- `pnpm guard:i18n`
- `pnpm --filter @pc/web run typecheck`
- `pnpm --filter @pc/web run test`
