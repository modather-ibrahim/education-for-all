// CMP-02 ChipGroup — single (radiogroup, roving tabindex, direction-aware arrows) and multiple (toggle buttons).
import { screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ChipGroup } from '../src/index.js';
import { LOCALES, expectNoAxeViolations, nextKey, prevKey, renderIn, type Locale } from './helpers.js';

const COPY = {
  ar: { label: 'الصفوف التجريبية', options: [{ value: 'a', label: 'الصف أ' }, { value: 'b', label: 'الصف ب' }, { value: 'c', label: 'الصف ج' }] },
  en: { label: 'Test classes', options: [{ value: 'a', label: 'Class A' }, { value: 'b', label: 'Class B' }, { value: 'c', label: 'Class C' }] },
} as const;

function Stateful({ locale, mode, initial, onChange }: { locale: Locale; mode: 'single' | 'multiple'; initial: string[]; onChange?: (v: string[]) => void }) {
  const [value, setValue] = useState<string[]>(initial);
  return (
    <ChipGroup
      label={COPY[locale].label}
      mode={mode}
      options={[...COPY[locale].options]}
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange?.(v);
      }}
    />
  );
}

describe.each(LOCALES)('ChipGroup (%s)', (locale) => {
  const { label, options } = COPY[locale];
  const [a, b, c] = options;

  describe('multiple', () => {
    it('is a named group of toggle buttons with aria-pressed', () => {
      renderIn(locale, <ChipGroup label={label} mode="multiple" options={[...options]} value={['b']} onChange={() => undefined} />);
      const group = screen.getByRole('group', { name: label });
      const chips = within(group).getAllByRole('button');
      expect(chips).toHaveLength(3);
      expect(within(group).getByRole('button', { name: a.label })).toHaveAttribute('aria-pressed', 'false');
      expect(within(group).getByRole('button', { name: b.label })).toHaveAttribute('aria-pressed', 'true');
    });

    it('clicking toggles membership through onChange', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn<(v: string[]) => void>();
      renderIn(locale, <ChipGroup label={label} mode="multiple" options={[...options]} value={['a']} onChange={onChange} />);
      await user.click(screen.getByRole('button', { name: c.label }));
      expect(onChange).toHaveBeenLastCalledWith(expect.arrayContaining(['a', 'c']));
      expect(onChange.mock.lastCall?.[0]).toHaveLength(2);
      await user.click(screen.getByRole('button', { name: a.label }));
      expect(onChange).toHaveBeenLastCalledWith([]);
    });

    it('selected chips show a check glyph, not colour alone (DS-05)', async () => {
      const user = userEvent.setup();
      renderIn(locale, <Stateful locale={locale} mode="multiple" initial={['a']} />);
      const chipA = screen.getByRole('button', { name: a.label });
      const chipB = screen.getByRole('button', { name: b.label });
      expect(chipA.querySelector('svg[data-icon="check"]')).not.toBeNull();
      expect(chipB.querySelector('svg[data-icon="check"]')).toBeNull();
      await user.click(chipB);
      expect(chipB).toHaveAttribute('aria-pressed', 'true');
      expect(chipB.querySelector('svg[data-icon="check"]')).not.toBeNull();
      await expectNoAxeViolations();
    });
  });

  describe('single', () => {
    it('is a named radiogroup of radios with aria-checked', () => {
      renderIn(locale, <ChipGroup label={label} mode="single" options={[...options]} value={['b']} onChange={() => undefined} />);
      const group = screen.getByRole('radiogroup', { name: label });
      const radios = within(group).getAllByRole('radio');
      expect(radios).toHaveLength(3);
      expect(within(group).getByRole('radio', { name: b.label })).toHaveAttribute('aria-checked', 'true');
      expect(within(group).getByRole('radio', { name: a.label })).toHaveAttribute('aria-checked', 'false');
      expect(within(group).getByRole('radio', { name: b.label }).querySelector('svg[data-icon="check"]')).not.toBeNull();
    });

    it('roving tabindex: only the checked chip is tabbable', () => {
      renderIn(locale, <ChipGroup label={label} mode="single" options={[...options]} value={['b']} onChange={() => undefined} />);
      expect(screen.getByRole('radio', { name: a.label })).toHaveAttribute('tabindex', '-1');
      expect(screen.getByRole('radio', { name: b.label })).toHaveAttribute('tabindex', '0');
      expect(screen.getByRole('radio', { name: c.label })).toHaveAttribute('tabindex', '-1');
    });

    it('roving tabindex: with nothing checked the first chip is tabbable', () => {
      renderIn(locale, <ChipGroup label={label} mode="single" options={[...options]} value={[]} onChange={() => undefined} />);
      expect(screen.getByRole('radio', { name: a.label })).toHaveAttribute('tabindex', '0');
      expect(screen.getByRole('radio', { name: b.label })).toHaveAttribute('tabindex', '-1');
    });

    it('Tab enters on the checked chip; arrows follow direction and select', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn<(v: string[]) => void>();
      renderIn(locale, <Stateful locale={locale} mode="single" initial={['a']} onChange={onChange} />);
      await user.tab();
      expect(screen.getByRole('radio', { name: a.label })).toHaveFocus();

      await user.keyboard(nextKey(locale));
      expect(screen.getByRole('radio', { name: b.label })).toHaveFocus();
      expect(onChange).toHaveBeenLastCalledWith(['b']);
      expect(screen.getByRole('radio', { name: b.label })).toHaveAttribute('aria-checked', 'true');
      expect(screen.getByRole('radio', { name: b.label })).toHaveAttribute('tabindex', '0');
      expect(screen.getByRole('radio', { name: a.label })).toHaveAttribute('tabindex', '-1');

      await user.keyboard(prevKey(locale));
      expect(screen.getByRole('radio', { name: a.label })).toHaveFocus();
      expect(onChange).toHaveBeenLastCalledWith(['a']);
      await expectNoAxeViolations();
    });

    it('clicking a chip selects only that chip', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn<(v: string[]) => void>();
      renderIn(locale, <ChipGroup label={label} mode="single" options={[...options]} value={['a']} onChange={onChange} />);
      await user.click(screen.getByRole('radio', { name: c.label }));
      expect(onChange).toHaveBeenLastCalledWith(['c']);
    });
  });
});
