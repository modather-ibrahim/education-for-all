// CMP-13 Skeleton — busy region with a text label, hidden shapes, no shimmer under reduced motion (WCAG 2.3.3).
import { describe, expect, it } from 'vitest';
import { Skeleton } from '../src/index.js';
import { LOCALES, expectNoAxeViolations, renderIn } from './helpers.js';

const LABEL = { ar: 'جارٍ تحميل القائمة التجريبية', en: 'Loading the test list' } as const;

describe.each(LOCALES)('Skeleton (%s)', (locale) => {
  it('is an aria-busy container whose accessible text is the label', async () => {
    const { container } = renderIn(locale, <Skeleton label={LABEL[locale]} lines={3} />);
    const busy = container.querySelector('[aria-busy="true"]');
    expect(busy).not.toBeNull();
    expect(busy).toHaveTextContent(LABEL[locale]);
    // nothing but the label is exposed: every other descendant with content or shape is aria-hidden
    let exposedText = '';
    if (busy) {
      const walker = document.createTreeWalker(busy, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (n.parentElement?.closest('[aria-hidden="true"]') === null) exposedText += n.textContent ?? '';
      }
    }
    exposedText = exposedText.trim();
    expect(exposedText).toBe(LABEL[locale]);
    await expectNoAxeViolations();
  });

  it('renders hidden shapes (one per line)', () => {
    const { container } = renderIn(locale, <Skeleton label={LABEL[locale]} lines={4} />);
    const hidden = container.querySelectorAll('[aria-hidden="true"]');
    expect(hidden.length).toBeGreaterThan(0);
    const shapes = [...hidden].flatMap((h) => [h, ...h.querySelectorAll('*')]).filter((el) => el.children.length === 0);
    expect(shapes.length).toBeGreaterThanOrEqual(4);
  });

  it('only animates behind motion-safe:', () => {
    const { container } = renderIn(locale, <Skeleton label={LABEL[locale]} lines={2} />);
    const tokens = [container, ...container.querySelectorAll('*')].flatMap((el) => [...el.classList]);
    for (const t of tokens.filter((c) => /animate-|transition/.test(c))) {
      expect(t, `class "${t}"`).toMatch(/^motion-safe:/);
    }
  });
});
