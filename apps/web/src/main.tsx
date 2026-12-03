import { StrictMode, useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { createRootRoute, createRoute, createRouter, Link, Outlet, redirect, RouterProvider, useNavigate } from '@tanstack/react-router';
import { t } from '@pc/i18n';
import { Button, Card, StaffShell, TextField } from '@pc/ui';
import { api, tenantStore } from './api.js';
import { DesignSystemGallery } from './gallery.js';
import { PreferencesContext, usePreferences, useT } from './i18n-context.js';
import { applyBeforeRender, loadPreferences, savePreferences, type DisplayPreferences } from './preferences.js';
// Self-hosted fonts bundled by Vite from installed packages (no CDN). Weights per T108 §3.2: 400 / 500 / 600.
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-500.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css';
import '@fontsource/ibm-plex-sans-arabic/latin-400.css';
import '@fontsource/ibm-plex-sans-arabic/latin-500.css';
import '@fontsource/ibm-plex-sans-arabic/latin-600.css';
import '@fontsource/noto-naskh-arabic/arabic-400.css';
import './styles.css';

/** The design-system gallery ships in dev builds, or when built with VITE_DS_GALLERY=1 for review. */
const GALLERY = import.meta.env.DEV || import.meta.env.VITE_DS_GALLERY === '1';

const navLink = 'rounded-sm text-label font-medium text-action-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring-color)';

function Shell() {
  const { prefs, update } = usePreferences();
  const tr = useT();
  return (
    <StaffShell
      appTitle={tr('app.title')}
      locale={prefs.locale}
      theme={prefs.theme}
      density={prefs.density}
      onLocaleChange={(locale) => update({ locale })}
      onThemeChange={(theme) => update({ theme })}
      onDensityChange={(density) => update({ density })}
      labels={{
        skipToContent: tr('shell.skip_to_content'),
        language: tr('shell.language'),
        otherLanguageName: tr('lang.switch'),
        theme: tr('shell.theme'),
        themeSystem: tr('shell.theme_system'),
        themeLight: tr('shell.theme_light'),
        themeDark: tr('shell.theme_dark'),
        density: tr('shell.density'),
        densityComfortable: tr('shell.density_comfortable'),
        densityCompact: tr('shell.density_compact'),
      }}
      nav={
        <>
          <Link to="/" className={navLink}>{tr('nav.home')}</Link>
          {GALLERY && <Link to="/design-system" className={navLink}>{tr('nav.design_system')}</Link>}
        </>
      }
      notice={<p className="rounded-sm border border-s-4 border-status-warning bg-status-warning-bg px-md py-sm text-body-sm text-text-primary">{tr('home.synthetic_notice')}</p>}
    >
      <Outlet />
    </StaffShell>
  );
}

function SignIn() {
  const tr = useT();
  const navigate = useNavigate();
  const [error, setError] = useState(false);
  return (
    <Card title={tr('auth.sign_in')}>
      <form
        className="grid max-w-[28rem] gap-md"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          tenantStore.set(String(f.get('tenant') ?? ''));
          try {
            await api.signIn(String(f.get('email')), String(f.get('password')));
            await navigate({ to: '/' });
          } catch {
            setError(true);
          }
        }}
      >
        <TextField label={tr('auth.email')} name="email" kind="email" required autoComplete="username" />
        <TextField label={tr('auth.password')} name="password" kind="password" required autoComplete="current-password" />
        <TextField label={tr('home.tenant')} name="tenant" kind="code" defaultValue={tenantStore.get()} />
        {error && <p role="alert" className="text-body-sm text-status-danger">{tr('auth.failed')}</p>}
        <Button type="submit" className="justify-self-start">{tr('auth.submit')}</Button>
      </form>
    </Card>
  );
}

function Home() {
  const { prefs } = usePreferences();
  const tr = useT();
  const me = useQuery({ queryKey: ['me', prefs.locale], queryFn: () => api.me(prefs.locale), retry: false });
  if (me.isError) return <SignIn />;
  if (!me.data) return null;
  return (
    <Card title={`${tr('home.welcome')} ${me.data.email}`}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-md gap-y-xs">
        <dt className="font-semibold">{tr('home.tenant')}</dt>
        <dd className="font-mono text-body-sm" dir="ltr">{me.data.tenantId}</dd>
      </dl>
    </Card>
  );
}

const rootRoute = createRootRoute({ component: Shell });
const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: Home });
// Outside dev/review builds the gallery is not bundled (GALLERY folds to false) and the path redirects home.
const galleryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/design-system',
  beforeLoad: () => {
    if (!GALLERY) throw redirect({ to: '/' });
  },
  component: GALLERY ? DesignSystemGallery : Home,
});
const router = createRouter({ routeTree: rootRoute.addChildren([homeRoute, galleryRoute]) });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

const initial = loadPreferences();
applyBeforeRender(initial);
document.title = t(initial.locale, 'app.title');

function App() {
  const [prefs, setPrefs] = useState<DisplayPreferences>(initial);
  const [client] = useState(() => new QueryClient());
  const update = useCallback((patch: Partial<DisplayPreferences>) => {
    setPrefs((current) => {
      const next = { ...current, ...patch };
      savePreferences(next);
      document.title = t(next.locale, 'app.title');
      return next;
    });
  }, []);
  return (
    <PreferencesContext.Provider value={{ prefs, update }}>
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </PreferencesContext.Provider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
