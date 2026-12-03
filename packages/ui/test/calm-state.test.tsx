// CMP-12 CalmState — honest sentence + optional first action; decoration hidden (WCAG 1.1.1).
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button, CalmState } from '../src/index.js';
import { LOCALES, allSvgsHidden, expectNoAxeViolations, renderIn } from './helpers.js';

const COPY = {
  ar: { title: 'لا طلبات بعد', body: 'ستظهر الطلبات التجريبية هنا عند وصولها.', action: 'إضافة طلب' },
  en: { title: 'No requests yet', body: 'Test requests will appear here when they arrive.', action: 'Add a request' },
} as const;

describe.each(LOCALES)('CalmState (%s)', (locale) => {
  const { title, body, action } = COPY[locale];

  it('renders a heading, the body and the optional action', async () => {
    renderIn(locale, <CalmState title={title} body={body} action={<Button>{action}</Button>} />);
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByText(body)).toBeVisible();
    expect(screen.getByRole('button', { name: action })).toBeInTheDocument();
    await expectNoAxeViolations();
  });

  it('renders without an action', () => {
    renderIn(locale, <CalmState title={title} body={body} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('hides its decorative illustration from assistive technology', () => {
    const { container } = renderIn(locale, <CalmState title={title} body={body} />);
    expect(container.querySelector('svg')).not.toBeNull();
    expect(allSvgsHidden(container)).toBe(true);
    expect(screen.queryByRole('img')).toBeNull();
  });
});
