import { useEffect, type ReactNode } from 'react';
import { ChipGroup } from './chip-group.js';
import { cn, FOCUS_RING } from './cn.js';
import { AppDirection } from './direction.js';
import { Icon } from './icons.js';

export type Locale = 'ar' | 'en';
export type ThemePreference = 'system' | 'light' | 'dark';
export type Density = 'comfortable' | 'compact';

export interface StaffShellLabels {
  readonly skipToContent: string;
  readonly language: string;
  /** The other language's own name, written in that language («English» / «العربية»). */
  readonly otherLanguageName: string;
  readonly theme: string;
  readonly themeSystem: string;
  readonly themeLight: string;
  readonly themeDark: string;
  readonly density: string;
  readonly densityComfortable: string;
  readonly densityCompact: string;
}

export interface StaffShellProps {
  readonly appTitle: string;
  readonly locale: Locale;
  readonly theme: ThemePreference;
  readonly density: Density;
  readonly onLocaleChange: (locale: Locale) => void;
  readonly onThemeChange: (theme: ThemePreference) => void;
  readonly onDensityChange: (density: Density) => void;
  readonly labels: StaffShellLabels;
  readonly nav?: ReactNode;
  readonly notice?: ReactNode;
  readonly children: ReactNode;
}

/** Applies theme and density to <html> (T108 §2.1: dark re-binds semantic tokens; compact re-binds spacing). */
export function applyDisplayPreferences(theme: ThemePreference, density: Density, root: HTMLElement = document.documentElement): void {
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
  root.setAttribute('data-density', density);
}

/** Staff application frame: skip link, banner with language/theme/density, main landmark (T108 §5, §2.4). */
export function StaffShell({ appTitle, locale, theme, density, onLocaleChange, onThemeChange, onDensityChange, labels, nav, notice, children }: StaffShellProps) {
  const other: Locale = locale === 'ar' ? 'en' : 'ar';
  useEffect(() => applyDisplayPreferences(theme, density), [theme, density]);
  return (
    <AppDirection locale={locale}>
      <div className="min-h-dvh bg-bg-canvas text-text-primary">
        <a
          href="#main"
          className={cn(
            'sr-only focus:not-sr-only focus:fixed focus:top-sm focus:start-sm focus:z-50 focus:rounded-sm focus:bg-bg-raised focus:px-md focus:py-sm focus:text-action-primary',
            FOCUS_RING,
          )}
        >
          {labels.skipToContent}
        </a>
        <header className="border-b border-border-subtle bg-bg-surface">
          <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-md px-md py-sm">
            <div className="flex flex-wrap items-center gap-lg">
              <span className="text-title-md text-text-primary">{appTitle}</span>
              {nav && <nav className="flex items-center gap-md">{nav}</nav>}
            </div>
            <div className="flex flex-wrap items-end gap-md">
              <ChipGroup
                label={labels.theme}
                mode="single"
                value={[theme]}
                onChange={(v) => onThemeChange((v[0] as ThemePreference | undefined) ?? 'system')}
                options={[
                  { value: 'system', label: labels.themeSystem },
                  { value: 'light', label: labels.themeLight },
                  { value: 'dark', label: labels.themeDark },
                ]}
              />
              <ChipGroup
                label={labels.density}
                mode="single"
                value={[density]}
                onChange={(v) => onDensityChange((v[0] as Density | undefined) ?? 'comfortable')}
                options={[
                  { value: 'comfortable', label: labels.densityComfortable },
                  { value: 'compact', label: labels.densityCompact },
                ]}
              />
              <div className="flex flex-col gap-xs">
                <span className="text-body-sm text-text-secondary" aria-hidden="true">{labels.language}</span>
                <button
                  type="button"
                  lang={other}
                  onClick={() => onLocaleChange(other)}
                  className={cn(
                    'inline-flex min-h-(--size-target-min) items-center gap-xs rounded-sm border border-border-strong bg-bg-surface px-sm text-label font-medium text-text-primary hover:bg-bg-sunken',
                    FOCUS_RING,
                  )}
                >
                  <Icon name="globe" size={18} />
                  {labels.otherLanguageName}
                </button>
              </div>
            </div>
          </div>
        </header>
        {notice && <div className="mx-auto max-w-6xl px-md pt-md">{notice}</div>}
        <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-md py-lg focus:outline-none">
          {children}
        </main>
      </div>
    </AppDirection>
  );
}
