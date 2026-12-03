// CMP-05 DualDatePicker — Hijri (Umm al-Qura) / Gregorian tabs, school week start, text entry, original input calendar kept.
import { screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DualDatePicker } from '../src/index.js';
import { LOCALES, expectNoAxeViolations, renderIn, type Locale } from './helpers.js';

type DualDate = { iso: string; inputCalendar: 'gregory' | 'islamic-umalqura' };

const LABELS = {
  ar: {
    label: 'تاريخ الغياب التجريبي',
    labels: {
      gregorian: 'ميلادي',
      hijri: 'هجري',
      textEntry: 'اكتب التاريخ',
      textEntryHint: 'بصيغة يوم/شهر/سنة',
      invalidDate: 'هذا التاريخ غير صحيح',
      previousMonth: 'الشهر السابق',
      nextMonth: 'الشهر التالي',
    },
  },
  en: {
    label: 'Test absence date',
    labels: {
      gregorian: 'Gregorian',
      hijri: 'Hijri',
      textEntry: 'Type the date',
      textEntryHint: 'As day/month/year',
      invalidDate: 'That date is not valid',
      previousMonth: 'Previous month',
      nextMonth: 'Next month',
    },
  },
} as const;

const VALUE: DualDate = { iso: '2026-10-27', inputCalendar: 'gregory' };
// Western or Arabic-Indic digits are both acceptable for day numbers (profile/preference, T108 §3.4).
const day = (n: number) => new RegExp(`^(${n}|${String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)] ?? d)})$`);
const weekdayNames = (locale: Locale, weekday: number): string[] => {
  const date = new Date(Date.UTC(2026, 9, 25 + weekday)); // 2026-10-25 is a Sunday (0)
  return ['long', 'short'].map((w) => new Intl.DateTimeFormat(locale, { weekday: w as 'long' | 'short', timeZone: 'UTC' }).format(date));
};

function setup(locale: Locale, opts: { weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6; defaultCalendar?: DualDate['inputCalendar']; value?: DualDate | null } = {}) {
  const onChange = vi.fn<(v: DualDate) => void>();
  const { label, labels } = LABELS[locale];
  renderIn(
    locale,
    <DualDatePicker
      label={label}
      value={opts.value === undefined ? VALUE : opts.value}
      onChange={onChange}
      weekStartsOn={opts.weekStartsOn ?? 6}
      locale={locale}
      labels={{ ...labels }}
      {...(opts.defaultCalendar ? { defaultCalendar: opts.defaultCalendar } : {})}
    />,
  );
  return { onChange, labels };
}

describe.each(LOCALES)('DualDatePicker (%s)', (locale) => {
  it('switches calendars with a two-tab tablist', async () => {
    const user = userEvent.setup();
    const { labels } = setup(locale);
    const tablist = screen.getByRole('tablist');
    expect(within(tablist).getAllByRole('tab')).toHaveLength(2);
    const greg = within(tablist).getByRole('tab', { name: labels.gregorian });
    const hijri = within(tablist).getByRole('tab', { name: labels.hijri });
    expect(greg).toHaveAttribute('aria-selected', 'true');
    await user.click(hijri);
    expect(hijri).toHaveAttribute('aria-selected', 'true');
    expect(greg).toHaveAttribute('aria-selected', 'false');
    await expectNoAxeViolations();
  });

  it('honours defaultCalendar', () => {
    const { labels } = setup(locale, { defaultCalendar: 'islamic-umalqura' });
    expect(screen.getByRole('tab', { name: labels.hijri })).toHaveAttribute('aria-selected', 'true');
  });

  it.each([6, 0, 1] as const)('the month grid starts its week on weekStartsOn=%i', (ws) => {
    setup(locale, { weekStartsOn: ws });
    const grid = screen.getByRole('grid');
    const headers = within(grid).getAllByRole('columnheader');
    expect(headers).toHaveLength(7);
    const first = headers[0];
    const text = `${first?.textContent ?? ''} ${first?.getAttribute('aria-label') ?? ''} ${first?.querySelector('abbr')?.getAttribute('title') ?? ''}`;
    expect(weekdayNames(locale, ws).some((n) => text.includes(n)), `first header "${text}"`).toBe(true);
  });

  it('clicking a Gregorian day reports the ISO date with inputCalendar "gregory"', async () => {
    const user = userEvent.setup();
    const { onChange } = setup(locale);
    await user.click(within(screen.getByRole('grid')).getByText(day(15)));
    expect(onChange).toHaveBeenLastCalledWith({ iso: '2026-10-15', inputCalendar: 'gregory' });
  });

  it('clicking a Hijri day preserves the input calendar (T108 §3.4, T098 §4.4)', async () => {
    const user = userEvent.setup();
    const { onChange, labels } = setup(locale);
    await user.click(screen.getByRole('tab', { name: labels.hijri }));
    // the Hijri grid shows Jumada al-Ula 1448 (2026-10-27 = 16/5/1448); its 20th is 2026-10-31
    await user.click(within(screen.getByRole('grid')).getByText(day(20)));
    expect(onChange).toHaveBeenLastCalledWith({ iso: '2026-10-31', inputCalendar: 'islamic-umalqura' });
  });

  it('previous/next month buttons move the grid', async () => {
    const user = userEvent.setup();
    const { onChange, labels } = setup(locale);
    await user.click(screen.getByRole('button', { name: labels.nextMonth }));
    await user.click(within(screen.getByRole('grid')).getByText(day(15)));
    expect(onChange).toHaveBeenLastCalledWith({ iso: '2026-11-15', inputCalendar: 'gregory' });
    await user.click(screen.getByRole('button', { name: labels.previousMonth }));
    await user.click(screen.getByRole('button', { name: labels.previousMonth }));
    await user.click(within(screen.getByRole('grid')).getByText(day(15)));
    expect(onChange).toHaveBeenLastCalledWith({ iso: '2026-09-15', inputCalendar: 'gregory' });
  });

  it('text entry parses D/M/YYYY and YYYY-MM-DD in the Gregorian calendar', async () => {
    const user = userEvent.setup();
    const { onChange, labels } = setup(locale);
    const field = screen.getByLabelText(labels.textEntry);
    expect(field).toHaveAccessibleDescription(expect.stringContaining(labels.textEntryHint));
    await user.clear(field);
    await user.type(field, '3/11/2026{Enter}');
    expect(onChange).toHaveBeenLastCalledWith({ iso: '2026-11-03', inputCalendar: 'gregory' });
    await user.clear(field);
    await user.type(field, '2026-12-01{Enter}');
    expect(onChange).toHaveBeenLastCalledWith({ iso: '2026-12-01', inputCalendar: 'gregory' });
  });

  it('text entry in the Hijri calendar, including Arabic-Indic digits', async () => {
    const user = userEvent.setup();
    const { onChange, labels } = setup(locale);
    await user.click(screen.getByRole('tab', { name: labels.hijri }));
    const field = screen.getByLabelText(labels.textEntry);
    await user.clear(field);
    await user.type(field, '1/6/1448{Enter}');
    expect(onChange).toHaveBeenLastCalledWith({ iso: '2026-11-11', inputCalendar: 'islamic-umalqura' });
    await user.clear(field);
    await user.type(field, '١٦/٥/١٤٤٨{Enter}');
    expect(onChange).toHaveBeenLastCalledWith({ iso: '2026-10-27', inputCalendar: 'islamic-umalqura' });
  });

  it('invalid text shows labels.invalidDate bound to the field and reports nothing', async () => {
    const user = userEvent.setup();
    const { onChange, labels } = setup(locale);
    const field = screen.getByLabelText(labels.textEntry);
    await user.clear(field);
    await user.type(field, '30/2/2026{Enter}');
    expect(screen.getByText(labels.invalidDate)).toBeVisible();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(expect.stringContaining(labels.invalidDate));
    expect(onChange).not.toHaveBeenCalled();
    await expectNoAxeViolations();
  });
});
