// CMP-03 TextField — persistent label above, bound hint/error, direction per kind (T108 §5).
import { screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TextField } from '../src/index.js';
import { LOCALES, expectNoAxeViolations, renderIn } from './helpers.js';

const COPY = {
  ar: { label: 'اسم الطالب', hint: 'كما في الوثيقة التجريبية', error: 'هذا الحقل مطلوب' },
  en: { label: 'Student name', hint: 'As on the test document', error: 'This field is required' },
} as const;

describe.each(LOCALES)('TextField (%s)', (locale) => {
  const { label, hint, error } = COPY[locale];

  it('has a persistent label element that precedes the input and names it', () => {
    renderIn(locale, <TextField label={label} />);
    const input = screen.getByLabelText(label);
    expect(input.tagName).toBe('INPUT');
    expect(screen.getByRole('textbox', { name: label })).toBe(input);
    const labelEl = screen.getByText(label).closest('label');
    expect(labelEl).not.toBeNull();
    // label comes before the input in document order (visually above, never a placeholder-only label)
    expect((labelEl as Node).compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('is not invalid without an error', () => {
    renderIn(locale, <TextField label={label} hint={hint} />);
    const input = screen.getByLabelText(label);
    expect(input).not.toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(hint);
  });

  it('binds hint and error through aria-describedby and sets aria-invalid', async () => {
    renderIn(locale, <TextField label={label} hint={hint} error={error} />);
    const input = screen.getByLabelText(label);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const ids = (input.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    const texts = ids.map((id) => document.getElementById(id)?.textContent ?? '');
    expect(texts.some((t) => t.includes(hint))).toBe(true);
    expect(texts.some((t) => t.includes(error))).toBe(true);
    expect(screen.getByText(error)).toBeVisible();
    await expectNoAxeViolations();
  });

  it.each(['email', 'url', 'code', 'password'] as const)('kind=%s is always dir="ltr"', (kind) => {
    const { container } = renderIn(locale, <TextField label={label} kind={kind} />);
    expect(container.querySelector('input')).toHaveAttribute('dir', 'ltr');
  });

  it('kind=name follows its content (dir="auto")', () => {
    const { container } = renderIn(locale, <TextField label={label} kind="name" />);
    expect(container.querySelector('input')).toHaveAttribute('dir', 'auto');
  });

  it('kind=text (default) sets no dir (inherits the page direction)', () => {
    const { container } = renderIn(locale, <TextField label={label} />);
    expect(container.querySelector('input')).not.toHaveAttribute('dir');
    const { container: c2 } = renderIn(locale, <TextField label={`${label} 2`} kind="text" />);
    expect(c2.querySelector('input')).not.toHaveAttribute('dir');
  });

  it('kind=password masks input', () => {
    const { container } = renderIn(locale, <TextField label={label} kind="password" />);
    expect(container.querySelector('input')).toHaveAttribute('type', 'password');
  });

  it('passes input attributes through and accepts typing', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderIn(locale, <TextField label={label} name="student" autoComplete="off" onChange={onChange} />);
    const input = screen.getByLabelText(label);
    expect(input).toHaveAttribute('name', 'student');
    await user.type(input, 'طالب تجريبي');
    expect(input).toHaveValue('طالب تجريبي');
    expect(onChange).toHaveBeenCalled();
    await expectNoAxeViolations();
  });
});
