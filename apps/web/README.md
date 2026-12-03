# @pc/web — web client

## Minimum supported browsers

| Browser | Minimum | Why |
|---|---|---|
| Chrome / Edge | **111** | Tailwind CSS v4 baseline (cascade layers, `@property`, `color-mix()`) |
| Safari (macOS / iOS) | **16.4** | same |
| Firefox | **128** | same |

The list is enforced in two places: `browserslist` in `package.json` and `build.target` in `vite.config.ts`.

## Direction (RTL/LTR)

- `<AppDirection>` from `@pc/ui` sets `<html lang dir>` **and** Radix `DirectionProvider` together.
- Only logical utilities are allowed: `ms-/me-`, `ps-/pe-`, `start-/end-`, `border-s/-e`, `text-start/end`.
  Physical ones (`ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`, …) fail lint (`logical/no-physical-classes`).

## Assets

Fonts (IBM Plex Sans Arabic, Noto Naskh Arabic) are bundled from installed `@fontsource` packages.
The built client makes **no request to any CDN**, so it runs on a `lan` device with no internet.

## Design system (T108, MS-02 S0)

- Tokens come from `@pc/ui/tokens.css` (generated from `packages/ui/tokens/tokens.json`); use semantic classes only
  (`bg-bg-canvas`, `text-text-primary`, `border-border-strong`, `p-md`, `text-body-md` …). Tailwind's default palette is
  switched off, and `guard:tokens` rejects raw colours and palette classes.
- Display preferences: `?lang=ar|en&theme=system|light|dark&density=comfortable|compact` (review links) → saved choice → defaults.
- Gallery: `/design-system` in `pnpm dev` (or a build with `VITE_DS_GALLERY=1`); never in a normal production bundle.
- E2E: `pnpm test:e2e` (Playwright, Chromium, one worker; starts Vite on port 5199).
