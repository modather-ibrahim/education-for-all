import * as RadixTabs from '@radix-ui/react-tabs';
import { useDirection } from '@radix-ui/react-direction';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  daysInGregorianMonth,
  daysInHijriMonth,
  fromHijri,
  gregorianIso,
  isoToUtcMs,
  parseDateText,
  toHijri,
  utcMsToIso,
  type Calendar,
  type DualDate,
} from './calendar.js';
import { cn, FOCUS_RING } from './cn.js';
import { Icon } from './icons.js';
import { TextField } from './text-field.js';

export interface DualDatePickerLabels {
  readonly gregorian: string;
  readonly hijri: string;
  readonly textEntry: string;
  readonly textEntryHint: string;
  readonly invalidDate: string;
  readonly previousMonth: string;
  readonly nextMonth: string;
}

export interface DualDatePickerProps {
  readonly label: string;
  readonly value: DualDate | null;
  readonly onChange: (value: DualDate) => void;
  readonly defaultCalendar?: Calendar;
  /** First day of the school week, 0 = Sunday … 6 = Saturday (market profile). */
  readonly weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  readonly locale: 'ar' | 'en';
  readonly labels: DualDatePickerLabels;
  readonly className?: string;
}

const DAY_MS = 86_400_000;
const addDays = (iso: string, n: number) => utcMsToIso(isoToUtcMs(iso) + n * DAY_MS);
const todayIso = () => new Date().toISOString().slice(0, 10);

interface MonthView {
  readonly firstIso: string;
  readonly length: number;
}

function monthOf(calendar: Calendar, iso: string): MonthView {
  if (calendar === 'gregory') {
    const [y, m] = iso.split('-').map(Number) as [number, number];
    return { firstIso: gregorianIso(y, m, 1), length: daysInGregorianMonth(y, m) };
  }
  const h = toHijri(iso);
  return { firstIso: fromHijri({ year: h.year, month: h.month, day: 1 }), length: daysInHijriMonth(h.year, h.month) };
}

function shiftMonth(calendar: Calendar, view: MonthView, delta: 1 | -1): string {
  if (calendar === 'gregory') {
    const [y, m] = view.firstIso.split('-').map(Number) as [number, number];
    const index = y * 12 + (m - 1) + delta;
    return gregorianIso(Math.floor(index / 12), (index % 12) + 1, 1);
  }
  const h = toHijri(view.firstIso);
  const index = h.year * 12 + (h.month - 1) + delta;
  return fromHijri({ year: Math.floor(index / 12), month: (index % 12) + 1, day: 1 });
}

function textOf(calendar: Calendar, iso: string): string {
  if (calendar === 'gregory') {
    const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
    return `${d}/${m}/${y}`;
  }
  const h = toHijri(iso);
  return `${h.day}/${h.month}/${h.year}`;
}

/**
 * CMP-05 (T108 §6.2, §3.4): dual Hijri (Umm al-Qura) / Gregorian date picker with a text-entry alternative.
 * The calendar the user picked in is reported as `inputCalendar` and must be stored (T098 §4.4).
 */
export function DualDatePicker({ label, value, onChange, defaultCalendar = 'gregory', weekStartsOn, locale, labels, className }: DualDatePickerProps) {
  const baseId = useId();
  const dir = useDirection();
  const [calendar, setCalendar] = useState<Calendar>(defaultCalendar);
  const [viewIso, setViewIso] = useState<string>(value?.iso ?? todayIso());
  const [focusIso, setFocusIso] = useState<string>(value?.iso ?? todayIso());
  const [focusPending, setFocusPending] = useState(false);
  const [text, setText] = useState(value ? textOf(defaultCalendar, value.iso) : '');
  const [dirty, setDirty] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const gridRef = useRef<HTMLTableElement>(null);

  const view = useMemo(() => monthOf(calendar, viewIso), [calendar, viewIso]);
  const intlLocale = `${locale}-u-ca-${calendar}-nu-latn`;
  const title = new Intl.DateTimeFormat(intlLocale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(isoToUtcMs(view.firstIso)));
  const fullDate = new Intl.DateTimeFormat(intlLocale, { dateStyle: 'full', timeZone: 'UTC' });
  const weekdayLong = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });
  // Arabic short weekday names are full words (الأربعاء) that collide on a phone; the narrow form fits and the
  // full name stays available through <abbr title>.
  const weekdayShort = new Intl.DateTimeFormat(locale, { weekday: locale === 'ar' ? 'narrow' : 'short', timeZone: 'UTC' });

  useEffect(() => {
    if (!dirty) setText(value ? textOf(calendar, value.iso) : '');
  }, [calendar, value, dirty]);

  useEffect(() => {
    if (!focusPending) return;
    gridRef.current?.querySelector<HTMLButtonElement>(`button[data-iso="${focusIso}"]`)?.focus();
    setFocusPending(false);
  }, [focusPending, focusIso, view]);

  const days = Array.from({ length: view.length }, (_, i) => addDays(view.firstIso, i));
  const lead = (new Date(isoToUtcMs(view.firstIso)).getUTCDay() - weekStartsOn + 7) % 7;
  const cells: Array<string | null> = [...Array<null>(lead).fill(null), ...days];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  const tabbable = days.includes(focusIso) ? focusIso : value && days.includes(value.iso) ? value.iso : view.firstIso;
  // 2026-10-25 is a Sunday: weekday index n is that date + n days.
  const weekday = (n: number) => new Date(Date.UTC(2026, 9, 25 + ((weekStartsOn + n) % 7)));

  const commit = (iso: string) => {
    onChange({ iso, inputCalendar: calendar });
    setFocusIso(iso);
    setViewIso(iso);
  };

  const commitText = () => {
    const iso = parseDateText(text, calendar);
    if (iso === null) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setDirty(false);
    commit(iso);
  };

  const onGridKey = (event: KeyboardEvent<HTMLButtonElement>, iso: string) => {
    const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const backward = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    const delta =
      event.key === forward ? 1 : event.key === backward ? -1 : event.key === 'ArrowDown' ? 7 : event.key === 'ArrowUp' ? -7 : null;
    if (delta === null) return;
    event.preventDefault();
    const next = addDays(iso, delta);
    setFocusIso(next);
    if (!days.includes(next)) setViewIso(next);
    setFocusPending(true);
  };

  const grid = (
    <div className="flex flex-col gap-sm">
      <div className="flex items-center justify-between gap-sm">
        <button
          type="button"
          aria-label={labels.previousMonth}
          onClick={() => setViewIso(shiftMonth(calendar, view, -1))}
          className={cn('inline-flex size-(--size-target-min) items-center justify-center rounded-sm text-text-primary hover:bg-bg-sunken', FOCUS_RING)}
        >
          <Icon name="chevron-previous" />
        </button>
        <span id={`${baseId}-title`} className="text-title-md text-text-primary" aria-live="polite">
          {title}
        </span>
        <button
          type="button"
          aria-label={labels.nextMonth}
          onClick={() => setViewIso(shiftMonth(calendar, view, 1))}
          className={cn('inline-flex size-(--size-target-min) items-center justify-center rounded-sm text-text-primary hover:bg-bg-sunken', FOCUS_RING)}
        >
          <Icon name="chevron-next" />
        </button>
      </div>
      <table ref={gridRef} role="grid" aria-labelledby={`${baseId}-title`} className="w-full table-fixed border-collapse text-center">
        <thead>
          <tr>
            {Array.from({ length: 7 }, (_, n) => (
              <th key={n} scope="col" role="columnheader" className="overflow-hidden pb-xs text-body-sm font-medium text-ellipsis whitespace-nowrap text-text-secondary">
                <abbr title={weekdayLong.format(weekday(n))} className="no-underline">
                  {weekdayShort.format(weekday(n))}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, w) => (
            <tr key={w}>
              {week.map((iso, d) =>
                iso === null ? (
                  <td key={d} />
                ) : (
                  <td key={iso} aria-selected={value?.iso === iso} className="p-2xs">
                    <button
                      type="button"
                      data-iso={iso}
                      tabIndex={iso === tabbable ? 0 : -1}
                      aria-label={fullDate.format(new Date(isoToUtcMs(iso)))}
                      aria-current={iso === todayIso() ? 'date' : undefined}
                      onClick={() => commit(iso)}
                      onKeyDown={(e) => onGridKey(e, iso)}
                      className={cn(
                        // Width follows the 7 columns (fits 360px, RTL-01); height keeps the target; never under 24px (WCAG 2.5.8).
                        'inline-flex min-h-(--size-target-min) w-full min-w-6 items-center justify-center rounded-sm text-body-md tabular-nums',
                        value?.iso === iso
                          ? 'bg-(--button-primary-background) text-(--button-primary-text)'
                          : 'text-text-primary hover:bg-bg-sunken',
                        iso === todayIso() && value?.iso !== iso && 'border border-border-strong',
                        FOCUS_RING,
                      )}
                    >
                      {days.indexOf(iso) + 1}
                    </button>
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <fieldset className={cn('flex flex-col gap-sm rounded-md border border-border-subtle bg-bg-surface p-md', className)}>
      <legend className="px-2xs text-label font-medium text-text-primary">{label}</legend>
      <RadixTabs.Root
        value={calendar}
        onValueChange={(v) => {
          setCalendar(v as Calendar);
          setDirty(false);
          setInvalid(false);
        }}
        className="flex flex-col gap-sm"
      >
        <RadixTabs.List aria-label={label} className="inline-flex gap-xs self-start rounded-sm bg-bg-sunken p-2xs">
          {(
            [
              ['gregory', labels.gregorian],
              ['islamic-umalqura', labels.hijri],
            ] as const
          ).map(([cal, name]) => (
            <RadixTabs.Trigger
              key={cal}
              value={cal}
              className={cn(
                'inline-flex min-h-(--size-target-min) items-center rounded-sm px-md text-label font-medium text-text-secondary',
                'data-[state=active]:bg-bg-surface data-[state=active]:text-action-primary data-[state=active]:[box-shadow:var(--elevation-1)]',
                FOCUS_RING,
              )}
            >
              {name}
            </RadixTabs.Trigger>
          ))}
        </RadixTabs.List>
        {(['gregory', 'islamic-umalqura'] as const).map((cal) => (
          <RadixTabs.Content key={cal} value={cal} forceMount hidden={cal !== calendar} tabIndex={-1}>
            {cal === calendar && grid}
          </RadixTabs.Content>
        ))}
      </RadixTabs.Root>
      <TextField
        label={labels.textEntry}
        hint={labels.textEntryHint}
        error={invalid ? labels.invalidDate : undefined}
        kind="code"
        inputMode="numeric"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setDirty(true);
          setInvalid(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commitText();
          }
        }}
        onBlur={() => {
          if (dirty && text.trim() !== '') commitText();
        }}
      />
    </fieldset>
  );
}
