// CMP-01 Button — T108 §6.2, DS-07 (no disabled without an explanation).
import { screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../src/index.js';
import { LOCALES, expectNoAxeViolations, renderIn } from './helpers.js';

const LABEL = { ar: 'حفظ المسودة', en: 'Save draft' } as const;
const REASON = { ar: 'أكمل الحقول المطلوبة أولاً', en: 'Fill in the required fields first' } as const;
const LOADING = { ar: 'جارٍ الحفظ', en: 'Saving' } as const;

// Type-level only (never executed): `disabled` is not part of the API (DS-07).
export function _typeOnlyNoDisabled() {
  return (
    <Button
      // @ts-expect-error — DS-07: use `unavailableReason`, never a bare `disabled`.
      disabled
    >
      x
    </Button>
  );
}

describe.each(LOCALES)('Button (%s)', (locale) => {
  it('renders a native button with type="button" by default and its label as name', () => {
    renderIn(locale, <Button>{LABEL[locale]}</Button>);
    const button = screen.getByRole('button', { name: LABEL[locale] });
    expect(button.tagName).toBe('BUTTON');
    expect(button).toHaveAttribute('type', 'button');
  });

  it('keeps an explicit type="submit"', () => {
    renderIn(locale, <Button type="submit">{LABEL[locale]}</Button>);
    expect(screen.getByRole('button')).toHaveAttribute('type', 'submit');
  });

  it.each(['primary', 'secondary', 'quiet'] as const)('variant %s renders and calls onClick', async (variant) => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderIn(locale, <Button variant={variant} onClick={onClick}>{LABEL[locale]}</Button>);
    await user.click(screen.getByRole('button', { name: LABEL[locale] }));
    expect(onClick).toHaveBeenCalledTimes(1);
    await expectNoAxeViolations();
  });

  it('activates with Enter and Space', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderIn(locale, <Button onClick={onClick}>{LABEL[locale]}</Button>);
    await user.tab();
    expect(screen.getByRole('button')).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  describe('unavailableReason (temporary unavailability with an explanation)', () => {
    it('is aria-disabled, stays focusable, shows and references the reason, and ignores activation', async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      renderIn(locale, <Button unavailableReason={REASON[locale]} onClick={onClick}>{LABEL[locale]}</Button>);
      const button = screen.getByRole('button', { name: LABEL[locale] });
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).not.toHaveAttribute('disabled');
      await user.tab();
      expect(button).toHaveFocus();
      const reason = screen.getByText(REASON[locale]);
      expect(reason).toBeVisible();
      expect(button.getAttribute('aria-describedby') ?? '').not.toBe('');
      expect(button).toHaveAccessibleDescription(REASON[locale]);
      await user.click(button);
      await user.keyboard('{Enter}');
      await user.keyboard(' ');
      expect(onClick).not.toHaveBeenCalled();
      await expectNoAxeViolations();
    });
  });

  describe('loading', () => {
    it('is aria-busy, keeps its label in the DOM, shows loadingLabel, and ignores clicks', async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      const { container } = renderIn(
        locale,
        <Button loading loadingLabel={LOADING[locale]} onClick={onClick}>
          {LABEL[locale]}
        </Button>,
      );
      const button = container.querySelector('button');
      expect(button).not.toBeNull();
      expect(button).toHaveAttribute('aria-busy', 'true');
      expect(button?.textContent).toContain(LABEL[locale]); // width kept: label stays in place
      expect(button?.textContent).toContain(LOADING[locale]);
      if (button) await user.click(button);
      expect(onClick).not.toHaveBeenCalled();
      await expectNoAxeViolations();
    });

    it('is not busy when not loading', () => {
      renderIn(locale, <Button>{LABEL[locale]}</Button>);
      expect(screen.getByRole('button')).not.toHaveAttribute('aria-busy', 'true');
      expect(screen.getByRole('button')).not.toHaveAttribute('aria-disabled', 'true');
    });
  });

  it('uses no physical-direction utility classes', () => {
    const { container } = renderIn(locale, <Button unavailableReason={REASON[locale]}>{LABEL[locale]}</Button>);
    const classes = [...container.querySelectorAll('[class]')].flatMap((el) => [...el.classList]);
    for (const c of classes) expect(c).not.toMatch(/^(-?(ml|mr|pl|pr)-|left-|right-|text-(left|right)$|float-(left|right)$|border-(l|r)(-|$)|rounded-(l|r|tl|tr|bl|br)(-|$))/);
  });
});
