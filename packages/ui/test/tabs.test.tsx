// CMP-07 Tabs — roles, logical arrow keys per direction, no disabled-tab API (absent beats disabled).
import { screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Tabs } from '../src/index.js';
import { LOCALES, expectNoAxeViolations, nextKey, prevKey, renderIn, type Locale } from './helpers.js';

const COPY = {
  ar: { label: 'أقسام الملف التجريبي', items: [['summary', 'الملخص', 'محتوى الملخص'], ['grades', 'الدرجات', 'محتوى الدرجات'], ['notes', 'الملاحظات', 'محتوى الملاحظات']] },
  en: { label: 'Test profile sections', items: [['summary', 'Summary', 'Summary content'], ['grades', 'Grades', 'Grades content'], ['notes', 'Notes', 'Notes content']] },
} as const;
const items = (locale: Locale) => COPY[locale].items.map(([id, label, content]) => ({ id, label, content: <p>{content}</p> }));

// Type-level only: there is no disabled-tab API (DS-07, CMP-07: what the user lacks is not rendered).
export function _typeOnlyNoDisabledTab() {
  return (
    <Tabs
      label="x"
      items={[
        {
          id: 'a',
          label: 'A',
          content: null,
          // @ts-expect-error — no `disabled` on tab items
          disabled: true,
        },
      ]}
    />
  );
}

describe.each(LOCALES)('Tabs (%s)', (locale) => {
  const { label, items: raw } = COPY[locale];
  const [first, second, third] = raw;

  it('renders a named tablist, tabs and the selected tabpanel', async () => {
    renderIn(locale, <Tabs label={label} items={items(locale)} />);
    const tablist = screen.getByRole('tablist', { name: label });
    expect(within(tablist).getAllByRole('tab')).toHaveLength(3);
    const tab = screen.getByRole('tab', { name: first[1] });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveTextContent(first[2]);
    expect(panel).toHaveAccessibleName(first[1]);
    await expectNoAxeViolations();
  });

  it('honours defaultValue', () => {
    renderIn(locale, <Tabs label={label} items={items(locale)} defaultValue={second[0]} />);
    expect(screen.getByRole('tab', { name: second[1] })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent(second[2]);
  });

  it(`arrow keys follow the direction (${locale === 'ar' ? 'ArrowLeft' : 'ArrowRight'} = next)`, async () => {
    const user = userEvent.setup();
    renderIn(locale, <Tabs label={label} items={items(locale)} />);
    await user.tab();
    expect(screen.getByRole('tab', { name: first[1] })).toHaveFocus();
    await user.keyboard(nextKey(locale));
    expect(screen.getByRole('tab', { name: second[1] })).toHaveFocus();
    expect(screen.getByRole('tab', { name: second[1] })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent(second[2]);
    await user.keyboard(nextKey(locale));
    expect(screen.getByRole('tab', { name: third[1] })).toHaveFocus();
    await user.keyboard(prevKey(locale));
    expect(screen.getByRole('tab', { name: second[1] })).toHaveFocus();
  });

  it('Tab from the active tab moves into the panel content order (single tab stop for the tablist)', async () => {
    const user = userEvent.setup();
    renderIn(locale, <Tabs label={label} items={items(locale)} />);
    await user.tab();
    expect(screen.getByRole('tab', { name: first[1] })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('tab', { name: second[1] })).not.toHaveFocus();
  });

  it('absent items are simply not rendered', () => {
    renderIn(locale, <Tabs label={label} items={items(locale).filter((i) => i.id !== 'grades')} />);
    expect(screen.getAllByRole('tab')).toHaveLength(2);
    expect(screen.queryByRole('tab', { name: second[1] })).toBeNull();
  });
});
