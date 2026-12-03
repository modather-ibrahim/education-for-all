import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { provisionDatabase } from '@pc/db/admin';
import type { AuthPort, AuthSession } from '@pc/ports';
import { startPostgres, SYNTHETIC, TEST_ROLE_PASSWORDS, type TestDatabase } from '@pc/testkit';
import { createApiApp, createDependencies, type ApiApp } from '../src/app.factory.js';
import type { ApiConfig } from '../src/config.js';
import { seedSynthetic } from '../src/seed.js';

export const USERS = {
  a: { email: 'admin.a@synthetic.test', password: 'synthetic-password-a', name: 'Admin A', role: 'school_admin' },
  b: { email: 'admin.b@synthetic.test', password: 'synthetic-password-b', name: 'Admin B', role: 'school_admin' },
};
export const SCHOOLS = {
  a: '0190f5a0-0000-7000-8000-0000000005aa',
  b: '0190f5a0-0000-7000-8000-0000000005bb',
};

export interface ApiHarness {
  pg: TestDatabase;
  urls: Record<'migrator' | 'app' | 'relay' | 'worker' | 'auth', string>;
  api: ApiApp;
  auth: AuthPort;
  config: ApiConfig;
  base: string;
  mfaSessionIds: Set<string>;
  stop(): Promise<void>;
}

export async function startApi(overrides: Partial<ApiConfig> = {}): Promise<ApiHarness> {
  const pg = await startPostgres();
  const { urls } = await provisionDatabase(pg.superuserUrl, TEST_ROLE_PASSWORDS);
  const webDist = await mkdtemp(join(tmpdir(), 'pc-web-'));
  await writeFile(join(webDist, 'index.html'), '<!doctype html><html lang="ar" dir="rtl"><body><div id="root"></div></body></html>');
  const config: ApiConfig = {
    webDist,
    profile: 'test',
    appDbUrl: urls.app,
    authDbUrl: urls.auth,
    authSecret: 'synthetic-test-secret-0123456789abcdef',
    publicUrl: 'http://localhost:3000',
    dataDir: await mkdtemp(join(tmpdir(), 'pc-api-')),
    maxUploadBytes: 256 * 1024,
    version: 'test',
    host: '127.0.0.1',
    port: 0,
    ...overrides,
  };
  const rawDeps = createDependencies(config);
  const mfaSessionIds = new Set<string>();
  const authProxy: AuthPort = {
    handle: (req) => rawDeps.auth.handle(req),
    createUserWithPassword: (input) => rawDeps.auth.createUserWithPassword(input),
    enrollTotp: (userId, options) => rawDeps.auth.enrollTotp(userId, options),
    confirmTotp: (userId, sessionId, code) => rawDeps.auth.confirmTotp(userId, sessionId, code),
    verifyMfa: (userId, sessionId, code, options) => rawDeps.auth.verifyMfa(userId, sessionId, code, options),
    verifyStepUp: (userId, sessionId, input) => rawDeps.auth.verifyStepUp(userId, sessionId, input),
    bindSessionTenant: (sessionId, tenantId) => rawDeps.auth.bindSessionTenant(sessionId, tenantId),
    touchSessionActivity: (sessionId, now) => rawDeps.auth.touchSessionActivity(sessionId, now),
    revokeSession: (sessionId) => rawDeps.auth.revokeSession(sessionId),
    revokeUserTenantSessions: (userId, tenantId, reason) => rawDeps.auth.revokeUserTenantSessions(userId, tenantId, reason),
    revokeAllUserSessions: (userId, reason) => rawDeps.auth.revokeAllUserSessions(userId, reason),
    suspendUser: (userId, reason) => rawDeps.auth.suspendUser(userId, reason),
    isUserSuspended: (userId) => rawDeps.auth.isUserSuspended(userId),
    hasTotpEnabled: (userId) => rawDeps.auth.hasTotpEnabled(userId),
    async getSession(headers: Headers): Promise<AuthSession | null> {
      const s = await rawDeps.auth.getSession(headers);
      if (!s) return null;
      return mfaSessionIds.has(s.sessionId) ? { ...s, mfaVerified: true } : s;
    },
  };
  const deps = { ...rawDeps, auth: authProxy };
  // Tenant A: a Sudanese-curriculum school in a UAE cell. Tenant B: a UK-curriculum school in KSA.
  await seedSynthetic({ migratorUrl: urls.migrator, auth: deps.auth, tenantId: SYNTHETIC.tenantA, tenantCode: 'a', countryProfile: 'UAE',
    school: { id: SCHOOLS.a, nameAr: 'مدرسة النيل', nameEn: 'Nile School', curriculum: 'SD' }, user: USERS.a });
  await seedSynthetic({ migratorUrl: urls.migrator, auth: deps.auth, tenantId: SYNTHETIC.tenantB, tenantCode: 'b', countryProfile: 'KSA',
    school: { id: SCHOOLS.b, nameAr: 'مدرسة الرياض', nameEn: 'Riyadh School', curriculum: 'UK' }, user: USERS.b });
  const api = await createApiApp(deps);
  await api.app.listen({ host: '127.0.0.1', port: 0 });
  const address = api.app.getHttpServer().address() as { port: number };
  return {
    pg, urls, api, auth: deps.auth, config, base: `http://127.0.0.1:${address.port}`, mfaSessionIds,
    async stop() {
      await api.close();
      await pg.stop();
    },
  };
}

/** Signs in through the real /api/auth endpoint (password-only: mfaVerified remains false). */
export async function signIn(base: string, user: { email: string; password: string }): Promise<string> {
  const res = await fetch(`${base}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
    body: JSON.stringify({ email: user.email, password: user.password }),
  });
  if (res.status !== 200) throw new Error(`sign-in failed: ${res.status} ${await res.text()}`);
  return res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}

/** Test-harness helper: signs in and marks ONLY that test session as MFA-verified (step-up remains undefined). */
export async function signInMfa(h: ApiHarness, user: { email: string; password: string }): Promise<string> {
  const cookie = await signIn(h.base, user);
  const res = await fetch(`${h.base}/api/auth/get-session`, { headers: { cookie } });
  const body = (await res.json()) as { session?: { id?: string } };
  if (body.session?.id) h.mfaSessionIds.add(body.session.id);
  return cookie;
}
