import type { EffectiveSettings, Me } from '@pc/contracts';

const TENANT_KEY = 'pc.tenant';
export const tenantStore = {
  get: () => localStorage.getItem(TENANT_KEY) ?? '',
  set: (id: string) => localStorage.setItem(TENANT_KEY, id),
};

async function call<T>(path: string, init: RequestInit = {}, locale = 'ar'): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('accept-language', locale);
  const tenant = tenantStore.get();
  if (tenant) headers.set('x-tenant-id', tenant);
  const res = await fetch(path, { ...init, headers, credentials: 'include' });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { problem: await res.json().catch(() => null) });
  return (await res.json()) as T;
}

export const api = {
  signIn: (email: string, password: string) =>
    call<unknown>('/api/auth/sign-in/email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) }),
  me: (locale: string) => call<Me>('/v1/me', {}, locale),
  effective: (schoolId: string, keys: string[], locale: string) =>
    call<EffectiveSettings>(`/v1/schools/${schoolId}/settings/effective?keys=${encodeURIComponent(keys.join(','))}`, {}, locale),
};
