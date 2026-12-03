// CMP-04 Combobox — Arabic-normalised search, full keyboard, ARIA 1.2 combobox pattern.
import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppDirection, Combobox } from '../src/index.js';
import { LOCALES, expectNoAxeViolations, renderIn } from './helpers.js';

const OPTIONS = [
  { value: 's1', label: 'أَحمد التجريبي' },
  { value: 's2', label: 'مدرسة الاختبار' },
  { value: 's3', label: 'Test Student' },
  { value: 's4', label: 'مصطفى المثال' },
];
const COPY = {
  ar: { label: 'البحث عن طالب', empty: 'لا نتائج مطابقة' },
  en: { label: 'Find a student', empty: 'No matching results' },
} as const;

describe.each(LOCALES)('Combobox (%s)', (locale) => {
  const { label, empty } = COPY[locale];
  const setup = (onChange = vi.fn<(v: string) => void>()) => {
    renderIn(locale, <Combobox label={label} options={OPTIONS} value={null} onChange={onChange} emptyText={empty} />);
    return { input: screen.getByRole('combobox', { name: label }), onChange };
  };

  it('is a named combobox, collapsed at first', () => {
    const { input } = setup();
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });

  it('typing opens a listbox referenced by aria-controls', async () => {
    const user = userEvent.setup();
    const { input } = setup();
    await user.type(input, 'ت');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    const listbox = screen.getByRole('listbox');
    expect(listbox.id).not.toBe('');
    expect(input.getAttribute('aria-controls')).toBe(listbox.id);
    await expectNoAxeViolations();
  });

  it('filters with Arabic normalisation on both sides: «احمد» finds «أَحمد»', async () => {
    const user = userEvent.setup();
    const { input } = setup();
    await user.type(input, 'احمد');
    const listbox = screen.getByRole('listbox');
    expect(within(listbox).getByRole('option', { name: 'أَحمد التجريبي' })).toBeInTheDocument();
    expect(within(listbox).queryByRole('option', { name: 'مدرسة الاختبار' })).toBeNull();
    expect(within(listbox).getAllByRole('option')).toHaveLength(1);
  });

  it('«مدرسه» finds «مدرسة», «مصطفي» finds «مصطفى», and Latin search ignores case', async () => {
    const user = userEvent.setup();
    const { input } = setup();
    await user.type(input, 'مدرسه');
    expect(screen.getByRole('option', { name: 'مدرسة الاختبار' })).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, 'مصطفي');
    expect(screen.getByRole('option', { name: 'مصطفى المثال' })).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, 'test STUDENT');
    expect(screen.getByRole('option', { name: 'Test Student' })).toBeInTheDocument();
  });

  it('shows emptyText when nothing matches', async () => {
    const user = userEvent.setup();
    const { input } = setup();
    await user.type(input, 'zzzz');
    expect(screen.getByText(empty)).toBeVisible();
    expect(screen.queryAllByRole('option')).toHaveLength(0);
  });

  it('ArrowDown opens and moves aria-activedescendant; Enter selects the active option', async () => {
    const user = userEvent.setup();
    const { input, onChange } = setup();
    await user.click(input);
    await user.keyboard('{ArrowDown}');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    const firstId = input.getAttribute('aria-activedescendant') ?? '';
    expect(firstId).not.toBe('');
    const first = document.getElementById(firstId);
    expect(first).toHaveAttribute('role', 'option');

    await user.keyboard('{ArrowDown}');
    const secondId = input.getAttribute('aria-activedescendant') ?? '';
    expect(secondId).not.toBe(firstId);
    const second = document.getElementById(secondId);
    expect(second).toHaveAttribute('role', 'option');
    const expected = OPTIONS.find((o) => second?.textContent?.includes(o.label))?.value;
    expect(expected).toBeDefined();

    expect(input).toHaveFocus(); // focus stays in the input (activedescendant pattern)
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith(expected);
  });

  it('clicking an option selects it', async () => {
    const user = userEvent.setup();
    const { input, onChange } = setup();
    await user.type(input, 'test');
    await user.click(screen.getByRole('option', { name: 'Test Student' }));
    expect(onChange).toHaveBeenCalledWith('s3');
  });

  it('Escape closes the list', async () => {
    const user = userEvent.setup();
    const { input } = setup();
    await user.type(input, 'ت');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});

describe.each(LOCALES)('Combobox label sync and blur (%s)', (locale) => {
  const { label, empty } = COPY[locale];
  const ui = (options: typeof OPTIONS, value: string | null, onChange = vi.fn<(v: string) => void>()) => (
    <AppDirection locale={locale}>
      <Combobox label={label} options={options} value={value} onChange={onChange} emptyText={empty} />
    </AppDirection>
  );
  const input = () => screen.getByRole('combobox', { name: label }) as HTMLInputElement;

  it('shows the new label when the options get new labels for the same selected value', () => {
    const { rerender } = render(ui(OPTIONS, 's2'));
    expect(input().value).toBe('مدرسة الاختبار');
    const relabelled = OPTIONS.map((o) => (o.value === 's2' ? { ...o, label: 'School of Testing' } : o));
    rerender(ui(relabelled, 's2'));
    expect(input().value).toBe('School of Testing');
  });

  it('shows the label of the new option when value changes', () => {
    const { rerender } = render(ui(OPTIONS, 's2'));
    rerender(ui(OPTIONS, 's3'));
    expect(input().value).toBe('Test Student');
  });

  it('is empty when value becomes null', () => {
    const { rerender } = render(ui(OPTIONS, 's3'));
    expect(input().value).toBe('Test Student');
    rerender(ui(OPTIONS, null));
    expect(input().value).toBe('');
  });

  it('blur without choosing reverts typed text to the selected label', async () => {
    const user = userEvent.setup();
    render(ui(OPTIONS, 's3'));
    await user.click(input());
    await user.clear(input());
    await user.type(input(), 'xyz');
    expect(input().value).toBe('xyz');
    await user.tab();
    expect(input().value).toBe('Test Student');
  });

  it('blur without choosing empties the text when value is null', async () => {
    const user = userEvent.setup();
    render(ui(OPTIONS, null));
    await user.type(input(), 'xyz');
    expect(input().value).toBe('xyz');
    await user.tab();
    expect(input().value).toBe('');
  });

  it('choosing with Enter then blurring keeps the chosen label and reports the value', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(v: string) => void>();
    render(ui(OPTIONS, null, onChange));
    await user.type(input(), 'test');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith('s3');
    expect(input().value).toBe('Test Student');
    await user.tab();
    expect(input().value).toBe('Test Student');
  });
});
