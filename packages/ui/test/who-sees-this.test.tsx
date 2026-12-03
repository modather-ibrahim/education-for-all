// CMP-19 WhoSeesThis — small eye button; audience text on hover/focus (WCAG 1.3.1).
import { screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { WhoSeesThis } from '../src/index.js';
import { LOCALES, expectNoAxeViolations, renderIn } from './helpers.js';

const COPY = {
  ar: { label: 'من يرى هذا؟', audience: 'المعلم التجريبي وولي الأمر التجريبي' },
  en: { label: 'Who sees this?', audience: 'The test teacher and the test guardian' },
} as const;

describe.each(LOCALES)('WhoSeesThis (%s)', (locale) => {
  const { label, audience } = COPY[locale];

  it('is a button named by label with an eye glyph', async () => {
    renderIn(locale, <WhoSeesThis label={label} audience={audience} />);
    const button = screen.getByRole('button', { name: label });
    expect(button.querySelector('svg[data-icon="eye"]')).not.toBeNull();
    expect(button).toHaveAttribute('type', 'button');
    await expectNoAxeViolations();
  });

  it('shows the audience in a tooltip on keyboard focus and hides it on Escape', async () => {
    const user = userEvent.setup();
    renderIn(locale, <WhoSeesThis label={label} audience={audience} />);
    await user.tab();
    expect(screen.getByRole('button', { name: label })).toHaveFocus();
    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveTextContent(audience);
    await expectNoAxeViolations();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
  });
});
