---
name: accessibility-wcag-arabic
description: >-
  Use when designing, building, or reviewing UI components, forms, tables,
  dialogs, keyboard navigation, or ARIA semantics to enforce WCAG 2.2 AA
  compliance across both Arabic RTL and English LTR in packages/ui and apps/web.
---

# Bilingual Accessibility (WCAG 2.2 AA — Arabic RTL & English LTR)

## Foundation Specs
- Grounded in `specs/11-UI-UX/T108-Arabic-First-Design-System.md`, `T102`–`T107`, `T140`, and `WCAG 2.2 AA`.

## Mandatory Rules

1. **Direction Mirroring (`@radix-ui/react-direction`):**
   - Wrap the application root and isolated preview/test harnesses in Radix `DirectionProvider` synced to active locale (`dir="rtl"` for `ar`, `dir="ltr"` for `en`).
   - Verify arrow-key navigation mirrors accurately in menus, tabs, sliders, and data grids.

2. **Semantic Landmarks & Accessible Names:**
   - Use proper HTML landmarks (`<header>`, `<nav>`, `<main>`, `<footer>`) and heading hierarchy (`<h1>`–`<h6>` without skipping levels).
   - Every interactive control (buttons, icon buttons, toggles, links, inputs) must have an accessible name in both `ar` and `en`.

3. **Keyboard & Focus Management:**
   - All flows must be 100% keyboard-operable with visible focus indicators (`:focus-visible`).
   - Trap focus inside modal dialogs/drawers and restore focus to the trigger element on close.
   - Maintain minimum touch/target ergonomics and avoid keyboard traps.

4. **Forms, Validation & Live Announcements:**
   - Associate `<label>` with every form control; bind validation errors via `aria-invalid="true"` and `aria-describedby`.
   - Use `aria-live="polite"` / `aria-live="assertive"` for async status, sync alerts, and form submission feedback.
   - Support accessible data tables (`<caption>`, `<th scope="col|row">`).

5. **Contrast & Non-Color State:**
   - Meet WCAG 2.2 AA contrast ratios: **>= 4.5:1** for normal text, **>= 3:1** for large text and UI components/borders.
   - Never convey status (paid/overdue, pass/fail, sync conflict) by color alone; always pair with text or explicit icon/label.

## Verification
- Test keyboard traversal and screen-reader semantics in both `dir="rtl"` (`ar`) and `dir="ltr"` (`en`).
- Run `pnpm lint` and `pnpm guard:i18n`.
