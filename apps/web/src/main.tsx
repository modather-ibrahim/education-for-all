import { StrictMode, createContext, useContext, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { createRootRoute, createRoute, createRouter, Link, Outlet, RouterProvider, useNavigate } from '@tanstack/react-router';
import { t, type Locale, type MessageKey } from '@pc/i18n';
import { AppDirection, Button, Card } from '@pc/ui';
import { api, tenantStore } from './api.js';
// Self-hosted fonts bundled by Vite from installed packages (no CDN).
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css';
import '@fontsource/ibm-plex-sans-arabic/latin-400.css';
import '@fontsource/ibm-plex-sans-arabic/latin-700.css';
import '@fontsource/noto-naskh-arabic/arabic-400.css';
import './styles.css';

const LocaleContext = createContext<{ locale: Locale; toggle: () => void }>({ locale: 'ar', toggle: () => undefined });
const useT = () => {
  const { locale } = useContext(LocaleContext);
  return (key: MessageKey) => t(locale, key);
};

function Shell() {
  const { toggle } = useContext(LocaleContext);
  const tr = useT();
  return (
    <div className="mx-auto max-w-4xl p-6">
      <header className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-brand">{tr('app.title')}</h1>
        <nav className="flex items-center gap-4">
          <Link to="/" className="text-brand underline-offset-4 hover:underline">{tr('nav.home')}</Link>
          <button type="button" onClick={toggle} className="rounded border border-brand px-3 py-1 text-sm">{tr('lang.switch')}</button>
        </nav>
      </header>
      <p className="mb-4 rounded bg-brand-soft ps-3 pe-3 py-2 text-sm text-warn">{tr('home.synthetic_notice')}</p>
      <Outlet />
    </div>
  );
}

function SignIn() {
  const tr = useT();
  const navigate = useNavigate();
  const [error, setError] = useState(false);
  return (
    <Card title={tr('auth.sign_in')}>
      <form
        className="grid gap-4"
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
        <label className="grid gap-1">{tr('auth.email')}<input name="email" type="email" required className="rounded border p-2" dir="ltr" /></label>
        <label className="grid gap-1">{tr('auth.password')}<input name="password" type="password" required className="rounded border p-2" dir="ltr" /></label>
        <label className="grid gap-1">{tr('home.tenant')}<input name="tenant" defaultValue={tenantStore.get()} className="rounded border p-2 font-mono text-sm" dir="ltr" /></label>
        {error && <p role="alert" className="text-warn">{tr('auth.failed')}</p>}
        <Button type="submit" className="justify-self-start">{tr('auth.submit')}</Button>
      </form>
    </Card>
  );
}

function Home() {
  const { locale } = useContext(LocaleContext);
  const tr = useT();
  const me = useQuery({ queryKey: ['me', locale], queryFn: () => api.me(locale), retry: false });
  if (me.isError) return <SignIn />;
  if (!me.data) return null;
  return (
    <Card title={`${tr('home.welcome')} ${me.data.email}`}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt className="font-bold">{tr('home.tenant')}</dt>
        <dd className="font-mono text-sm" dir="ltr">{me.data.tenantId}</dd>
      </dl>
    </Card>
  );
}

const rootRoute = createRootRoute({ component: Shell });
const router = createRouter({ routeTree: rootRoute.addChildren([createRoute({ getParentRoute: () => rootRoute, path: '/', component: Home })]) });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

function App() {
  const [locale, setLocale] = useState<Locale>('ar');
  const [client] = useState(() => new QueryClient());
  return (
    <LocaleContext.Provider value={{ locale, toggle: () => setLocale((l) => (l === 'ar' ? 'en' : 'ar')) }}>
      <AppDirection locale={locale}>
        <QueryClientProvider client={client}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </AppDirection>
    </LocaleContext.Provider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
