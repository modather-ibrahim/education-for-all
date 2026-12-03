---
name: t108-design-system
description: >-
  Use when creating or changing any visual UI in apps/web or packages/ui: design tokens
  (colour, spacing, radius, elevation, motion, breakpoints), Arabic/Latin typography,
  components CMP-01..32, icons, bilingual copy and voice, the bilingual dictionary, or
  dates/numbers/money display. Derived from specs/11-UI-UX/T108 (APPROVED, DEC-053).
---

# T108 — Arabic-first, dual-native design system

**Source of truth:** `specs/11-UI-UX/T108-Arabic-First-Design-System.md` (frozen; read the cited § before building). This skill is subordinate to `ACTIVE-DECISIONS.md`, `docs/` and `CLAUDE.md`; it complements `react-tanstack-rtl` (stack mechanics) and `accessibility-wcag-arabic` (ARIA/keyboard). Spirit: **«ورق، وحبر، وضوء» — calm that gets things done.**

## 1. Non-negotiables (CLAUDE.md bans apply unchanged)
- **Logical properties only** (`ms-/me-/ps-/pe-/start-/end-`, `margin-inline-*`, `inset-inline-*`, `text-start/end`); never `ml-/mr-/pl-/pr-/left-/right-`, `text-left/right`, `float-left/right` (lint + static guard).
- **Zero CDN**: fonts via installed `@fontsource/*` imported from JS (not via Tailwind `@import`, which breaks relative `url()` on Windows); icons bundled locally.
- **React 19 + Vite 8 + TanStack Router/Query + Tailwind v4 + Radix `DirectionProvider`** (`AppDirection` in `@pc/ui` sets `<html lang dir>` and Radix together). No Next.js, no heavy animation libraries (`DS-08`).
- **WCAG 2.2 AA in both `ar` (RTL) and `en` (LTR)**; every string native in both catalogs of `packages/i18n` (golden lock), never machine-translated (`DEC-053`).

## 2. Principles `DS-01..08` (T108 §1)
`DS-01` semantic tokens only (never a primitive/hex in a component) · `DS-02` logical not physical · `DS-03` **Arabic sets the scale**, Latin is tuned to it · `DS-04` **one action colour, one AI colour** — `color.ai` is used for AI suggestions and nothing else · `DS-05` state = colour **+ symbol + text** · `DS-06` calm by default (light shadows, short motion, alarm only when urgent) · `DS-07` **absent beats disabled**: what the user lacks is not rendered; temporary disabling only with an explanation · `DS-08` light on the network.

## 3. Tokens (T108 §2) — three layers, Tailwind v4 `@theme`
- Layers: **primitive** `<family>.<step>` → **semantic** `<category>.<role>.<state>` → **component** `<component>.<part>.<property>`. Components consume semantic/component tokens only.
- Implementation in `packages/ui/src/tokens.css`: CSS custom properties named after the T108 token with dots → dashes (`color.text.primary` → `--color-text-primary`), exposed to Tailwind v4 via `@theme`. **Dark mode re-binds the semantic variables** (e.g. under `[data-theme="dark"]`); components never change. Compact density re-binds spacing tokens (staff only; never for `SB-1..2`).
- **Use the approved values in §2.2** (light/dark pairs; e.g. `color.bg.canvas #FAF8F4/#111315`, `color.action.primary #0B5E61/#5CC3C2`, `color.ai #5143B8/#AFA4FF`, `color.focus.ring` 2 px + 2 px offset). `color.border.subtle` (1.49:1) is decorative only — interactive boundaries use `color.border.strong`.
- Child/subject colours `kin.*` always pair with their **shape** (circle, triangle, square, eight-point star, leaf, rhombus, hexagon, wave). No religious symbols or flags.
- Spacing on a 4 px grid (`space.2xs..2xl`), `size.target.min` 44 (compact ≥ 32, never < 24), `size.row.grid` 48/36 · radius `sm 6 / md 12 / lg 20 / child 24` · elevation `0..3` (dark mode expresses elevation by **lighter surfaces**, not shadows) · motion `instant 80 / quick 160 / calm 240 / celebrate 600 (SB-1..2 only)`; **`prefers-reduced-motion` → ≤ 120 ms cross-fade or none** · slide direction is logical (next page enters from `end`) · breakpoints `compact 360 / medium 600 / expanded 1024 / wide 1440`; reading length 50–65 chars (ar), 60–75 (en).
- **Contrast is computed, not eyeballed**: every text pair ≥ 4.5:1, UI boundaries ≥ 3:1, recomputed automatically whenever a token changes (§2.3, §10).

## 4. Typography (T108 §3)
- Interface: **IBM Plex Sans Arabic** + its Latin pair · documents/PDF: **Noto Naskh Arabic** · young learners (`SB-1..2`): a friendly open face (candidate *Readex Pro*, OFL — verify licence before adding) · numbers in grids: **tabular** (`font-variant-numeric: tabular-nums`).
- Scale `type.display 32 … type.body.sm 14`, with **different line heights per script** (ar ≈ 1.45–1.75, en ≈ 1.2–1.5): apply via `:lang(ar)` / `:lang(en)`. Latin paired at size factor ≈ 0.95–1.0 in mixed text. Muted text never below 14 px.
- No ALL CAPS in English buttons; no kashida justification in Arabic; **start-aligned, never justified**.
- Learner bands `SB-1 ×1.5`, `SB-2 ×1.25`, `SB-3 ×1.1`, `SB-4 ×1.0`.

## 5. Direction, numbers, dates, money (T108 §3.4, §5)
- `lang`/`dir` from the root with no direction flash (`RTL-01`); **bidi-isolate** names, codes, amounts and numbers inside text (`<bdi>` / `unicode-bidi: isolate`).
- Email/URL/code inputs are always `dir="ltr"`; name inputs follow their content (`dir="auto"`).
- Tables: column order follows direction; the **fixed column is at the start**. Stepper/“Why?” bars start at the logical start. Every gesture has a button alternative (2.5.7).
- Digits by profile and user preference (Arabic-Indic or Western); **IDs, codes and references always Western digits**. Hijri/Gregorian per market profile, **original input calendar preserved**; formats via `Intl` with the school profile (British/American English). Money: amount + currency per language, separators per profile.
- Icons: **mirror** what shows direction (back/forward, arrows, next, undo/redo, progress, nested lists); **never mirror** clock, check, search, play, headset, logos, numbers, time-series charts.

## 6. Components `CMP-01..32` (T108 §6)
- Build each with the §6.1 template: purpose · anatomy · variants · **states** (default, hover, focus, active, loading, error, **absent by permission**) · keyboard · accessibility (role, name, WCAG refs) · direction · low-bandwidth behaviour · where used.
- Core rules to remember: buttons have short verb labels and keep width while loading; **no disabled button without an explanation** (`CMP-01`) · persistent labels above fields, error bound to the field (`CMP-03`) · searchable pickers use **Arabic normalisation** (`CMP-04`, same rules as `app.ar_normalize`) · dual Hijri/Gregorian date picker with text entry (`CMP-05`) · list engine with saved views, bulk actions, governed export (`CMP-08`) · dialog only for dangerous confirmation, focus trapped and restored (`CMP-15`) · status messages announced without stealing focus (`CMP-14`) · command palette `⌘K/Ctrl+K`, fully keyboard, **shows only what the user owns** (`CMP-30`) · AI ghost text in `color.ai`, `Tab` accepts, `Esc` rejects, **never auto-accepts**, absent when the feature is off (`CMP-31`) · sensitive banners (vault, emergency, impersonation, hold, closed year) are labelled regions never covered on scroll (`CMP-29`).
- Low bandwidth (§6.4): font subsets per language with `font-display: swap`; initial payload ≤ 300 KB (≤ 150 KB economy); images on demand; any data-changing component shows a **“not sent yet”** state when working locally.

## 7. Voice and copy (T108 §8–§9)
- **Write each language as if it were the original**; equivalence of meaning, function and warmth, not word count. Message shapes (§8.4): success = what happened + what next; error = what, why, next step; empty = reassurance + first action; access denied = **no disclosure** + a path.
- **Arabic:** modern standard, warm, active voice; buttons as **gender-neutral verbal nouns** ("إرسال"، "تقديم عذر"); address forms that do not reveal gender ("يمكنك"، "طلبك"); no exclamation marks, no technical codes ("لم يُنشر بعد" not "403").
- **English:** plain, warm, second person, sentence case, contractions welcome; verb-first specific buttons ("Send excuse", never "Submit"/"OK"/"Click here"); **British or American spelling by school profile**.
- **Dictionary (§9):** use the 96 approved terms (§9.1); English level/term names vary by `curriculum.profile` (UK "Year 7" / US "Grade 7" / IB "MYP 2", §9.2); Arabic variants by market profile, **the authority's official term wins** (§9.3). Add new terms to the dictionary before using them.

## 8. Accessibility mapping (T108 §7)
1.4.3/1.4.11 via computed contrast · 1.4.1 via `DS-05` · 2.1.1 full keyboard (grids, palettes, AI field) · 2.4.7/2.4.11 visible, unobscured focus · 2.5.7 button alternative to dragging · 2.5.8 target size · 3.2.6 help in a consistent place · 3.3.7 no redundant entry · 3.3.8 accessible authentication (passkeys, no cognitive tests) · 4.1.3 status messages · screen-reader labels in both languages and `lang` declared on mixed-language fragments (3.1.2).

## 9. Independence (T108 §11, `PL-CO-09`)
Original visual identity, icons and illustrations; **every font and icon set licence verified and recorded** before shipping; no names, terms or assets from the reference platform or competitors; **no photos of real children**.

## 10. Verification before handoff (T108 §10)
- `pnpm lint` (logical classes) · `pnpm guard:static` (CDN, physical CSS) · `pnpm guard:i18n` (parity + approved texts) · `pnpm guard:licenses` · `pnpm --filter @pc/web run build` (payload budget).
- Tokens live in `packages/ui/tokens/tokens.json` only; regenerate with `node packages/ui/tokens/build.mjs`. `pnpm guard:contrast` (every pair, both themes, coverage) and `pnpm guard:tokens` (drift, raw colours, Tailwind palette classes, `max-w-md`-style classes that collide with spacing steps) run in `guard:all`.
- `pnpm test:e2e` (gallery `/design-system`: axe incl. contrast in ar/en × light/dark).
- Direction: screenshots in `ar` and `en` of every new component/screen (`RTL-01..17`).
- **Live check by Neon (Antigravity) in the browser:** RTL/LTR, keyboard paths, WCAG 2.2 AA, both themes, compact density, reduced motion.
