// StaffShell — skip link, landmarks, <html lang dir data-theme data-density>, language/theme/density controls.
import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { StaffShell } from '../src/index.js';
import { LOCALES, expectNoAxeViolations, type Locale } from './helpers.js';

const LABELS = {
  ar: {
    appTitle: 'المنصة التجريبية',
    content: 'محتوى الصفحة التجريبية',
    nav: 'الرئيسية',
    notice: 'بيانات اصطناعية فقط',
    labels: {
      skipToContent: 'الانتقال إلى المحتوى',
      language: 'اللغة',
      otherLanguageName: 'English',
      theme: 'المظهر',
      themeSystem: 'حسب الجهاز',
      themeLight: 'فاتح',
      themeDark: 'داكن',
      density: 'الكثافة',
      densityComfortable: 'مريحة',
      densityCompact: 'مضغوطة',
    },
  },
  en: {
    appTitle: 'Test platform',
    content: 'Test page content',
    nav: 'Home',
    notice: 'Synthetic data only',
    labels: {
      skipToContent: 'Skip to content',
      language: 'Language',
      otherLanguageName: 'العربية',
      theme: 'Theme',
      themeSystem: 'System',
      themeLight: 'Light',
      themeDark: 'Dark',
      density: 'Density',
      densityComfortable: 'Comfortable',
      densityCompact: 'Compact',
    },
  },
} as const;

type ShellProps = ComponentProps<typeof StaffShell>;
type Overrides = Partial<Pick<ShellProps, 'theme' | 'density' | 'onLocaleChange' | 'onThemeChange' | 'onDensityChange'>>;

function shell(locale: Locale, o: Overrides = {}) {
  const c = LABELS[locale];
  return (
    <StaffShell
      appTitle={c.appTitle}
      locale={locale}
      theme={o.theme ?? 'system'}
      density={o.density ?? 'comfortable'}
      onLocaleChange={o.onLocaleChange ?? (() => undefined)}
      onThemeChange={o.onThemeChange ?? (() => undefined)}
      onDensityChange={o.onDensityChange ?? (() => undefined)}
      labels={{ ...c.labels }}
      nav={<a href="#home">{c.nav}</a>}
      notice={<p>{c.notice}</p>}
    >
      <p>{c.content}</p>
    </StaffShell>
  );
}

describe.each(LOCALES)('StaffShell (%s)', (locale) => {
  const c = LABELS[locale];
  const other: Locale = locale === 'ar' ? 'en' : 'ar';

  it('sets <html lang dir> for the locale', () => {
    render(shell(locale));
    expect(document.documentElement).toHaveAttribute('lang', locale);
    expect(document.documentElement).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
  });

  it('first Tab focuses a skip link to #main', async () => {
    const user = userEvent.setup();
    render(shell(locale));
    await user.tab();
    const skip = screen.getByRole('link', { name: c.labels.skipToContent });
    expect(skip).toHaveFocus();
    expect(skip).toHaveAttribute('href', '#main');
  });

  it('has banner and main landmarks; main is #main and holds the children', async () => {
    render(shell(locale));
    const banner = screen.getByRole('banner');
    expect(banner).toHaveTextContent(c.appTitle);
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('id', 'main');
    expect(within(main).getByText(c.content)).toBeInTheDocument();
    expect(screen.getByText(c.nav)).toBeInTheDocument();
    expect(screen.getByText(c.notice)).toBeInTheDocument();
    await expectNoAxeViolations();
  });

  it('language button carries lang of the other locale and requests it', async () => {
    const user = userEvent.setup();
    const onLocaleChange = vi.fn<(l: Locale) => void>();
    render(shell(locale, { onLocaleChange }));
    const button = screen.getByRole('button', { name: new RegExp(c.labels.otherLanguageName) });
    expect(button).toHaveAttribute('lang', other);
    await user.click(button);
    expect(onLocaleChange).toHaveBeenCalledWith(other);
  });

  it('theme is a radio group; selecting calls onThemeChange', async () => {
    const user = userEvent.setup();
    const onThemeChange = vi.fn<(t: 'system' | 'light' | 'dark') => void>();
    render(shell(locale, { theme: 'dark', onThemeChange }));
    const group = screen.getByRole('radiogroup', { name: c.labels.theme });
    expect(within(group).getAllByRole('radio')).toHaveLength(3);
    expect(within(group).getByRole('radio', { name: c.labels.themeDark })).toHaveAttribute('aria-checked', 'true');
    await user.click(within(group).getByRole('radio', { name: c.labels.themeLight }));
    expect(onThemeChange).toHaveBeenCalledWith('light');
  });

  it('density is a radio group; selecting calls onDensityChange', async () => {
    const user = userEvent.setup();
    const onDensityChange = vi.fn<(d: 'comfortable' | 'compact') => void>();
    render(shell(locale, { onDensityChange }));
    const group = screen.getByRole('radiogroup', { name: c.labels.density });
    expect(within(group).getAllByRole('radio')).toHaveLength(2);
    expect(within(group).getByRole('radio', { name: c.labels.densityComfortable })).toHaveAttribute('aria-checked', 'true');
    await user.click(within(group).getByRole('radio', { name: c.labels.densityCompact }));
    expect(onDensityChange).toHaveBeenCalledWith('compact');
  });

  it('reflects theme on <html data-theme>: light/dark set, system removes it', () => {
    const { rerender } = render(shell(locale, { theme: 'dark' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    rerender(shell(locale, { theme: 'light' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    rerender(shell(locale, { theme: 'system' }));
    expect(document.documentElement).not.toHaveAttribute('data-theme');
  });

  it('reflects density on <html data-density>', () => {
    const { rerender } = render(shell(locale, { density: 'compact' }));
    expect(document.documentElement).toHaveAttribute('data-density', 'compact');
    rerender(shell(locale, { density: 'comfortable' }));
    expect(document.documentElement.getAttribute('data-density')).not.toBe('compact');
  });

  it('switching locale re-points <html lang dir>', () => {
    const { rerender } = render(shell(locale));
    rerender(shell(other));
    expect(document.documentElement).toHaveAttribute('lang', other);
    expect(document.documentElement).toHaveAttribute('dir', other === 'ar' ? 'rtl' : 'ltr');
  });
});
