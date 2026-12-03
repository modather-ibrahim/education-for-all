// Shared test helpers (not a test file: no `.test.` in the name).
import axe from 'axe-core';
import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { expect } from 'vitest';
import { AppDirection } from '../src/index.js';

export type Locale = 'ar' | 'en';
export const LOCALES: readonly Locale[] = ['ar', 'en'];

/** Render inside AppDirection so Radix + <html lang dir> follow the locale. */
export function renderIn(locale: Locale, ui: ReactElement): RenderResult {
  return render(<AppDirection locale={locale}>{ui}</AppDirection>);
}

/** The key that means "next" along the inline axis for the given direction. */
export const nextKey = (locale: Locale): string => (locale === 'ar' ? '{ArrowLeft}' : '{ArrowRight}');
export const prevKey = (locale: Locale): string => (locale === 'ar' ? '{ArrowRight}' : '{ArrowLeft}');

/**
 * axe-core in jsdom, WCAG A/AA rules only. jsdom cannot compute colour, so contrast is
 * disabled here and is proven instead by tokens-lib.test.ts (computed) and the Playwright run.
 */
export async function expectNoAxeViolations(context: Element = document.body): Promise<void> {
  const results = await axe.run(context, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}

/** Every `svg` inside `root` is hidden from assistive technology (itself or via an ancestor). */
export function allSvgsHidden(root: Element): boolean {
  return [...root.querySelectorAll('svg')].every((svg) => svg.closest('[aria-hidden="true"]') !== null);
}
