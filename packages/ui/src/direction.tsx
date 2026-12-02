import { DirectionProvider } from '@radix-ui/react-direction';
import { useEffect, type ReactNode } from 'react';

export interface AppDirectionProps {
  readonly locale: 'ar' | 'en';
  readonly children: ReactNode;
}

/** Sets <html lang/dir> and Radix's DirectionProvider together, so primitives and layout always agree. */
export function AppDirection({ locale, children }: AppDirectionProps) {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale, dir]);
  return <DirectionProvider dir={dir}>{children}</DirectionProvider>;
}
