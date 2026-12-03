// CMP-16 Tooltip — appears on keyboard focus, dismissible with Escape (WCAG 1.4.13).
import { screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Tooltip } from '../src/index.js';
import { LOCALES, expectNoAxeViolations, renderIn } from './helpers.js';

const COPY = {
  ar: { trigger: 'تفاصيل', content: 'آخر تحديث للبيانات التجريبية' },
  en: { trigger: 'Details', content: 'Last update of the test data' },
} as const;

describe.each(LOCALES)('Tooltip (%s)', (locale) => {
  const { trigger, content } = COPY[locale];

  it('is not shown before interaction', () => {
    renderIn(locale, <Tooltip content={content}><button type="button">{trigger}</button></Tooltip>);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('appears on keyboard focus and describes its trigger', async () => {
    const user = userEvent.setup();
    renderIn(locale, <Tooltip content={content}><button type="button">{trigger}</button></Tooltip>);
    await user.tab();
    const button = screen.getByRole('button', { name: trigger });
    expect(button).toHaveFocus();
    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveTextContent(content);
    expect(button).toHaveAccessibleDescription(content);
    await expectNoAxeViolations();
  });

  it('closes on Escape and keeps focus on the trigger', async () => {
    const user = userEvent.setup();
    renderIn(locale, <Tooltip content={content}><button type="button">{trigger}</button></Tooltip>);
    await user.tab();
    await screen.findByRole('tooltip');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    expect(screen.getByRole('button', { name: trigger })).toHaveFocus();
  });
});
