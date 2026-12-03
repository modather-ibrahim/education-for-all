// CMP-17 QuietCounter — a calm number; alarm colour only when urgent, and then with text (WCAG 1.4.1).
import { describe, expect, it } from 'vitest';
import { QuietCounter } from '../src/index.js';
import { LOCALES, expectNoAxeViolations, renderIn } from './helpers.js';

const COPY = {
  ar: { label: 'طلبات بانتظارك', urgent: 'عاجل' },
  en: { label: 'Requests waiting', urgent: 'Urgent' },
} as const;

describe.each(LOCALES)('QuietCounter (%s)', (locale) => {
  const { label, urgent } = COPY[locale];

  it('exposes label and number as text; the number is tabular and bidi-isolated', async () => {
    const { container } = renderIn(locale, <QuietCounter value={7} label={label} />);
    expect(container).toHaveTextContent(label);
    const bdi = container.querySelector('bdi');
    expect(bdi).not.toBeNull();
    expect(bdi?.textContent?.trim()).toMatch(/^(7|٧)$/);
    const tabular = bdi?.closest('.tabular-nums') ?? bdi?.querySelector('.tabular-nums');
    expect(tabular, 'tabular-nums on or around the number').toBeTruthy();
    await expectNoAxeViolations();
  });

  it('non-urgent: no urgent marker and no danger styling', () => {
    const { container } = renderIn(locale, <QuietCounter value={3} label={label} urgentLabel={urgent} />);
    expect(container.querySelector('[data-urgent="true"]')).toBeNull();
    expect(container).not.toHaveTextContent(urgent);
    const classes = [container, ...container.querySelectorAll('*')].flatMap((el) => [...el.classList]);
    expect(classes.filter((c) => c.includes('danger'))).toEqual([]);
  });

  it('urgent: data-urgent="true" plus the urgent label as text (not colour alone)', async () => {
    const { container } = renderIn(locale, <QuietCounter value={12} label={label} urgent urgentLabel={urgent} />);
    expect(container.querySelector('[data-urgent="true"]')).not.toBeNull();
    expect(container).toHaveTextContent(urgent);
    expect(container.querySelector('bdi')?.textContent?.trim()).toMatch(/^(12|١٢)$/);
    await expectNoAxeViolations();
  });
});
