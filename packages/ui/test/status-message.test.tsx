// CMP-14 StatusMessage — announced without stealing focus (WCAG 4.1.3), glyph + text (DS-05).
import { screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppDirection, StatusMessage } from '../src/index.js';
import { LOCALES, expectNoAxeViolations, renderIn } from './helpers.js';

const COPY = {
  ar: { info: 'معلومة', success: 'تم', warning: 'تنبيه', danger: 'خطأ', body: 'هذه رسالة تجريبية.', dismiss: 'إغلاق الرسالة', other: 'زر آخر' },
  en: { info: 'Info', success: 'Done', warning: 'Warning', danger: 'Error', body: 'This is a test message.', dismiss: 'Close message', other: 'Other button' },
} as const;
const TONES = ['info', 'success', 'warning', 'danger'] as const;

describe.each(LOCALES)('StatusMessage (%s)', (locale) => {
  const copy = COPY[locale];

  it.each(TONES)('tone %s: correct live role, glyph and tone text', async (tone) => {
    renderIn(locale, <StatusMessage tone={tone} toneLabel={copy[tone]}>{copy.body}</StatusMessage>);
    const role = tone === 'danger' ? 'alert' : 'status';
    const region = screen.getByRole(role);
    expect(region).toHaveTextContent(copy[tone]);
    expect(region).toHaveTextContent(copy.body);
    expect(region.querySelector('svg[data-icon]')).not.toBeNull();
    expect(screen.queryByRole(tone === 'danger' ? 'status' : 'alert')).toBeNull();
    await expectNoAxeViolations();
  });

  it('appearing does not move focus', async () => {
    const user = userEvent.setup();
    const { rerender } = renderIn(locale, <button type="button">{copy.other}</button>);
    await user.tab();
    const other = screen.getByRole('button', { name: copy.other });
    expect(other).toHaveFocus();
    rerender(
      <AppDirection locale={locale}>
        <button type="button">{copy.other}</button>
        <StatusMessage tone="danger" toneLabel={copy.danger} onDismiss={() => undefined} dismissLabel={copy.dismiss}>
          {copy.body}
        </StatusMessage>
      </AppDirection>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.other })).toHaveFocus();
  });

  it('has no dismiss button without onDismiss', () => {
    renderIn(locale, <StatusMessage tone="info" toneLabel={copy.info}>{copy.body}</StatusMessage>);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('dismiss button is named by dismissLabel and calls onDismiss', async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    renderIn(
      locale,
      <StatusMessage tone="success" toneLabel={copy.success} onDismiss={onDismiss} dismissLabel={copy.dismiss}>
        {copy.body}
      </StatusMessage>,
    );
    await user.click(screen.getByRole('button', { name: copy.dismiss }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    await expectNoAxeViolations();
  });
});
