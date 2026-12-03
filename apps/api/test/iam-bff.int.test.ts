import { createHmac } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, sql } from '@pc/db';
import { withRawClientForTests } from '@pc/db/admin';
import { newId } from '@pc/ports';
import { SYNTHETIC } from '@pc/testkit';
import { SCHOOLS, signIn, signInMfa, startApi, USERS, type ApiHarness } from './harness.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- assertions inspect untyped JSON
const json = (r: Response): Promise<any> => r.json();
const as = (cookie: string, tenant: string, extra: Record<string, string> = {}) => ({
  cookie,
  'x-tenant-id': tenant,
  ...extra,
});

/** RFC 6238 TOTP generator (SHA-1, 6 digits, 30s period) for synthetic test verification. */
function generateTotp(base32Secret: string, timestampMs = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const cleaned = base32Secret.toUpperCase().replace(/[\s=]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const ch of cleaned) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) throw new Error(`Invalid base32 character: ${ch}`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  const counter = Math.floor(timestampMs / 1000 / 30);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter), 0);

  const hmac = createHmac('sha1', Buffer.from(bytes)).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

async function getSessionId(base: string, cookie: string): Promise<string> {
  const res = await fetch(`${base}/api/auth/get-session`, { headers: { cookie } });
  const body = (await res.json()) as { session?: { id?: string } };
  if (!body.session?.id) throw new Error('Expected active session ID from /api/auth/get-session');
  return body.session.id;
}

interface RawHttpResponse {
  status: number;
  setCookies: string[];
  bodyText: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- assertions inspect untyped JSON
  json(): any;
}

/** Sends HTTP over TCP via node:http so custom Host headers are preserved (fetch strips Host). */
function httpRequestWithHost(
  urlStr: string,
  opts: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  } = {},
): Promise<RawHttpResponse> {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const req = httpRequest(
      {
        hostname: u.hostname,
        port: u.port,
        path: `${u.pathname}${u.search}`,
        method: opts.method ?? 'GET',
        headers: opts.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const bodyText = Buffer.concat(chunks).toString('utf8');
          const rawSetCookie = res.headers['set-cookie'];
          const setCookies = Array.isArray(rawSetCookie) ? rawSetCookie : rawSetCookie ? [rawSetCookie] : [];
          resolve({
            status: res.statusCode ?? 0,
            setCookies,
            bodyText,
            json: () => JSON.parse(bodyText),
          });
        });
      },
    );
    req.on('error', reject);
    if (opts.body !== undefined) req.write(opts.body);
    req.end();
  });
}

describe('BFF Subdomain Tenant Resolution (profile: cell)', () => {
  let hCell: ApiHarness;
  let subA = 'tenant-a-cell';
  let subB = 'tenant-b-cell';

  beforeAll(async () => {
    hCell = await startApi({ profile: 'cell' });
    await withRawClientForTests(hCell.pg.superuserUrl, async (c) => {
      const existingA = await c.query<{ subdomain: string }>(
        'select subdomain from core_tenancy.tenant_directory where tenant_id = $1',
        [SYNTHETIC.tenantA],
      );
      if (existingA.rows[0]?.subdomain) {
        subA = existingA.rows[0].subdomain;
      } else {
        await c.query(
          `insert into core_tenancy.tenant_directory (tenant_id, subdomain, country_profile, region)
           values ($1, $2, 'UAE', 'me-dubai-1') on conflict (tenant_id) do update set subdomain = excluded.subdomain`,
          [SYNTHETIC.tenantA, subA],
        );
      }

      const existingB = await c.query<{ subdomain: string }>(
        'select subdomain from core_tenancy.tenant_directory where tenant_id = $1',
        [SYNTHETIC.tenantB],
      );
      if (existingB.rows[0]?.subdomain) {
        subB = existingB.rows[0].subdomain;
      } else {
        await c.query(
          `insert into core_tenancy.tenant_directory (tenant_id, subdomain, country_profile, region)
           values ($1, $2, 'KSA', 'me-riyadh-1') on conflict (tenant_id) do update set subdomain = excluded.subdomain`,
          [SYNTHETIC.tenantB, subB],
        );
      }
    });
  });

  afterAll(async () => {
    await hCell?.stop();
  });

  it('requires tenant subdomain host in cell profile, binds session to Tenant A, ignores/rejects header spoofing, and refuses Tenant B host', async () => {
    const signInRes = await httpRequestWithHost(`${hCell.base}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
        host: `${subA}.school.example`,
      },
      body: JSON.stringify({ email: USERS.a.email, password: USERS.a.password }),
    });
    expect(signInRes.status).toBe(200);
    const cookieA = signInRes.setCookies.map((c) => c.split(';')[0]).join('; ');

    // Without matching tenant host (only raw x-tenant-id in cell profile), request must NOT succeed.
    const rawHeaderOnly = await httpRequestWithHost(`${hCell.base}/v1/me`, {
      headers: { cookie: cookieA, 'x-tenant-id': SYNTHETIC.tenantA },
    });
    expect([401, 404]).toContain(rawHeaderOnly.status);

    // With Tenant A host, resolves Tenant A (200).
    const hostOk = await httpRequestWithHost(`${hCell.base}/v1/me`, {
      headers: { cookie: cookieA, host: `${subA}.school.example` },
    });
    expect(hostOk.status).toBe(200);
    expect(hostOk.json().tenantId).toBe(SYNTHETIC.tenantA);

    // Spoofing x-tenant-id: tenantB alongside Tenant A host is ignored (stays Tenant A) or rejected.
    const spoofed = await httpRequestWithHost(`${hCell.base}/v1/me`, {
      headers: {
        cookie: cookieA,
        host: `${subA}.school.example`,
        'x-tenant-id': SYNTHETIC.tenantB,
      },
    });
    if (spoofed.status === 200) {
      expect(spoofed.json().tenantId).toBe(SYNTHETIC.tenantA);
    } else {
      expect([400, 403, 404]).toContain(spoofed.status);
    }

    // Reusing Tenant A session cookie against Tenant B host fails (403/404), never leaks Tenant B.
    const crossHost = await httpRequestWithHost(`${hCell.base}/v1/me`, {
      headers: { cookie: cookieA, host: `${subB}.school.example` },
    });
    expect([403, 404]).toContain(crossHost.status);
  });
});

describe('MS-01 Slice 2: IAM, BFF, F1 Identity Documents, and Support Access (profile: test)', () => {
  let h: ApiHarness;
  let adminUserId: string;
  let schoolBInTenantA: string;
  let adminMfaCookieA: string;

  const mfaEnrollUser = { email: 'mfa.enroll@synthetic.test', password: 'synthetic-password-mfa', name: 'MFA Enroll User' };
  const idleAdminUser = { email: 'idle.admin@synthetic.test', password: 'synthetic-password-idle-a', name: 'Idle Admin' };
  const idleGuardianUser = { email: 'idle.guard@synthetic.test', password: 'synthetic-password-idle-g', name: 'Idle Guardian' };
  const rt03User = { email: 'tech.rt03@synthetic.test', password: 'synthetic-password-rt03', name: 'Tech Admin RT03' };
  const suspendTargetUser = { email: 'suspend.target@synthetic.test', password: 'synthetic-password-susp', name: 'Suspend Target' };
  let suspendTargetId: string;
  const guardianUser = { email: 'gal.guardian@synthetic.test', password: 'synthetic-password-gal', name: 'GAL Guardian' };
  let guardianUserId: string;
  const adminBUser = { email: 'admin.campus.b@synthetic.test', password: 'synthetic-password-campb', name: 'Campus B Admin' };
  const registrarUser = { email: 'registrar.rt15@synthetic.test', password: 'synthetic-password-rt15', name: 'Registrar RT15' };
  const safeguardingBUser = { email: 'safeguard.b@synthetic.test', password: 'synthetic-password-rt13', name: 'Safeguarding B' };
  const safeguardingTenantBUser = { email: 'safeguard.tb@synthetic.test', password: 'synthetic-password-rt13b', name: 'Safeguarding TB' };
  const supportUser = { email: 'support.rtp2@synthetic.test', password: 'synthetic-password-rtp2', name: 'Support RTP2' };
  let supportUserId: string;
  const dualCampusUser = { email: 'dual.f1@synthetic.test', password: 'synthetic-password-dualf1', name: 'Dual F1 User' };
  const rt01User = { email: 'group.rt01@synthetic.test', password: 'synthetic-password-rt01', name: 'Group Admin RT01' };
  const rt21User = { email: 'dpo.rt21@synthetic.test', password: 'synthetic-password-rt21', name: 'DPO RT21' };
  const rt22User = { email: 'auditor.rt22@synthetic.test', password: 'synthetic-password-rt22', name: 'Auditor RT22' };
  const mfaTakeoverUser = { email: 'mfa.takeover@synthetic.test', password: 'synthetic-password-takeover', name: 'MFA Takeover Target' };
  const multiTenantUser = { email: 'multi.tenant@synthetic.test', password: 'synthetic-password-multit', name: 'Multi Tenant User' };
  let multiTenantUserId: string;
  const campusBOnlyUser = { email: 'campus.b.only@synthetic.test', password: 'synthetic-password-camponlyb', name: 'Campus B Only User' };
  let campusBOnlyUserId: string;

  let sharedIdentityDocId: string;

  beforeAll(async () => {
    h = await startApi();
    adminMfaCookieA = await signInMfa(h, USERS.a);
    const meRes = await fetch(`${h.base}/v1/me`, { headers: as(adminMfaCookieA, SYNTHETIC.tenantA) });
    adminUserId = (await json(meRes)).userId;

    const mfaEnrollId = await h.auth.createUserWithPassword(mfaEnrollUser);
    const idleAdminId = await h.auth.createUserWithPassword(idleAdminUser);
    const idleGuardianId = await h.auth.createUserWithPassword(idleGuardianUser);
    const rt03Id = await h.auth.createUserWithPassword(rt03User);
    suspendTargetId = await h.auth.createUserWithPassword(suspendTargetUser);
    guardianUserId = await h.auth.createUserWithPassword(guardianUser);
    const adminBId = await h.auth.createUserWithPassword(adminBUser);
    const registrarId = await h.auth.createUserWithPassword(registrarUser);
    const safeguardingBId = await h.auth.createUserWithPassword(safeguardingBUser);
    const safeguardingTenantBId = await h.auth.createUserWithPassword(safeguardingTenantBUser);
    supportUserId = await h.auth.createUserWithPassword(supportUser);
    const dualCampusId = await h.auth.createUserWithPassword(dualCampusUser);
    const rt01Id = await h.auth.createUserWithPassword(rt01User);
    const rt21Id = await h.auth.createUserWithPassword(rt21User);
    const rt22Id = await h.auth.createUserWithPassword(rt22User);
    const mfaTakeoverId = await h.auth.createUserWithPassword(mfaTakeoverUser);
    multiTenantUserId = await h.auth.createUserWithPassword(multiTenantUser);
    campusBOnlyUserId = await h.auth.createUserWithPassword(campusBOnlyUser);

    schoolBInTenantA = newId();
    const adminDb = createDatabase({ url: h.urls.migrator, max: 1 });
    await adminDb.withTenant(SYNTHETIC.tenantA, async (tx) => {
      await tx.execute(sql`
        insert into core_tenancy.schools (tenant_id, id, name_ar, name_en, curriculum_profile, created_by)
        values (${SYNTHETIC.tenantA}, ${schoolBInTenantA}, 'الفرع الثاني', 'Campus B', 'SD', 'test')
      `);
      // Keep USERS.a as the ONLY active school_admin on Tenant A for last-admin lockout verification;
      // use RT-04/RT-15/RT-13/etc. for auxiliary sensitive test accounts (RT-15 on Campus B holds
      // tenancy.guardianship.manage + tenancy.identity_document.view_masked without adding a second school_admin).
      await tx.execute(sql`
        insert into core_tenancy.memberships (tenant_id, id, user_id, role, school_id, created_by)
        values (${SYNTHETIC.tenantA}, ${newId()}, ${mfaEnrollId}, 'RT-04', ${SCHOOLS.a}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${idleAdminId}, 'RT-04', ${SCHOOLS.a}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${idleGuardianId}, 'guardian', ${SCHOOLS.a}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${rt03Id}, 'RT-03', ${SCHOOLS.a}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${suspendTargetId}, 'RT-08', ${SCHOOLS.a}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${guardianUserId}, 'guardian', ${SCHOOLS.a}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${adminBId}, 'RT-15', ${schoolBInTenantA}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${registrarId}, 'RT-15', ${SCHOOLS.a}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${safeguardingBId}, 'RT-13', ${schoolBInTenantA}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${supportUserId}, 'RT-P2', ${SCHOOLS.a}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${dualCampusId}, 'guardian', ${SCHOOLS.a}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${dualCampusId}, 'RT-15', ${schoolBInTenantA}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${rt01Id}, 'RT-01', ${SCHOOLS.a}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${rt21Id}, 'RT-21', ${SCHOOLS.a}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${rt22Id}, 'RT-22', ${SCHOOLS.a}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${mfaTakeoverId}, 'RT-04', ${SCHOOLS.a}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${multiTenantUserId}, 'RT-08', ${SCHOOLS.a}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${multiTenantUserId}, 'guardian', ${schoolBInTenantA}, 'test'),
               (${SYNTHETIC.tenantA}, ${newId()}, ${campusBOnlyUserId}, 'RT-08', ${schoolBInTenantA}, 'test')
      `);
    });
    await adminDb.withTenant(SYNTHETIC.tenantB, async (tx) => {
      await tx.execute(sql`
        insert into core_tenancy.memberships (tenant_id, id, user_id, role, school_id, created_by)
        values (${SYNTHETIC.tenantB}, ${newId()}, ${safeguardingTenantBId}, 'RT-13', ${SCHOOLS.b}, 'test'),
               (${SYNTHETIC.tenantB}, ${newId()}, ${multiTenantUserId}, 'RT-08', ${SCHOOLS.b}, 'test')
      `);
    });
    await adminDb.close();
  });

  afterAll(async () => {
    await h?.stop();
  });

  it('a) blocks case/encoding variations of native sign-up routes with 404', async () => {
    for (const path of ['/api/auth/SIGN-UP/email', '/api/auth/sign-up%2Femail']) {
      const res = await fetch(`${h.base}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
        body: JSON.stringify({ email: 'attacker@synthetic.test', password: 'synthetic-password-123', name: 'Blocked' }),
      });
      expect(res.status).toBe(404);
    }
  });

  it('c) Real TOTP MFA enrollment, verification, and 15-minute step-up (FS-IAM-01)', async () => {
    const cookie = await signIn(h.base, mfaEnrollUser);

    const meInitial = await fetch(`${h.base}/v1/me`, { headers: as(cookie, SYNTHETIC.tenantA) });
    expect(meInitial.status).toBe(200);
    const meInitialBody = await json(meInitial);
    expect(meInitialBody).toMatchObject({ hasMfa: false, stepUpActive: false });
    const mfaEnrollUserId = meInitialBody.userId as string;

    const sensitiveBefore = await fetch(`${h.base}/v1/authz/explain`, {
      method: 'POST',
      headers: as(cookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({
        targetUserId: mfaEnrollUserId,
        resourceType: 'tenancy.student',
        action: 'tenancy.student.view',
      }),
    });
    expect(sensitiveBefore.status).toBe(403);

    const enrollRes = await fetch(`${h.base}/v1/iam/mfa/enroll`, {
      method: 'POST',
      headers: as(cookie, SYNTHETIC.tenantA),
    });
    expect([200, 201]).toContain(enrollRes.status);
    const { secret, otpauthUri } = (await json(enrollRes)) as { secret: string; otpauthUri: string };
    expect(secret.length).toBeGreaterThanOrEqual(16);
    expect(otpauthUri).toContain('otpauth://');

    const badVerify = await fetch(`${h.base}/v1/iam/mfa/verify`, {
      method: 'POST',
      headers: as(cookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ code: '000000' }),
    });
    expect([400, 401, 422]).toContain(badVerify.status);

    const now = Date.now();
    const initialCode = generateTotp(secret, now - 30_000);
    const validVerify = await fetch(`${h.base}/v1/iam/mfa/verify`, {
      method: 'POST',
      headers: as(cookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ code: initialCode }),
    });
    expect(validVerify.status).toBe(200);
    expect(await json(validVerify)).toMatchObject({ mfaVerified: true });

    // S2-H2: Replaying the exact same TOTP code on mfa/verify must fail (422).
    const replayVerify = await fetch(`${h.base}/v1/iam/mfa/verify`, {
      method: 'POST',
      headers: as(cookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ code: initialCode }),
    });
    expect(replayVerify.status).toBe(422);

    const sensitiveAfter = await fetch(`${h.base}/v1/authz/explain`, {
      method: 'POST',
      headers: as(cookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({
        targetUserId: mfaEnrollUserId,
        resourceType: 'tenancy.student',
        action: 'tenancy.student.view',
      }),
    });
    expect(sensitiveAfter.status).toBe(200);

    const meAfterMfa = await fetch(`${h.base}/v1/me`, { headers: as(cookie, SYNTHETIC.tenantA) });
    expect(await json(meAfterMfa)).toMatchObject({ hasMfa: true, stepUpActive: false });

    // Step-up required route must reject adminMfaCookieA before step-up.
    const supportBeforeStepUp = await fetch(`${h.base}/v1/trust/support-access`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({
        supportUserId,
        modules: ['config'],
        durationHours: 2,
        reason: 'Step-up check before verification',
      }),
    });
    expect(supportBeforeStepUp.status).toBe(403);

    // Password-only downgrade on step-up must be rejected once TOTP is enabled (401).
    const passwordDowngrade = await fetch(`${h.base}/v1/iam/step-up`, {
      method: 'POST',
      headers: as(cookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ password: mfaEnrollUser.password }),
    });
    expect(passwordDowngrade.status).toBe(401);

    const stepUpCode = generateTotp(secret, now);
    const stepUpRes = await fetch(`${h.base}/v1/iam/step-up`, {
      method: 'POST',
      headers: as(cookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ totpCode: stepUpCode }),
    });
    expect(stepUpRes.status).toBe(200);
    const stepUpBody = await json(stepUpRes);
    expect(stepUpBody.mfaVerified).toBe(true);
    expect(typeof stepUpBody.stepUpVerifiedAt).toBe('string');

    // S2-H2: Replaying the exact same TOTP code on step-up must fail (422).
    const replayStepUp = await fetch(`${h.base}/v1/iam/step-up`, {
      method: 'POST',
      headers: as(cookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ totpCode: stepUpCode }),
    });
    expect(replayStepUp.status).toBe(422);

    const meAfterStepUp = await fetch(`${h.base}/v1/me`, { headers: as(cookie, SYNTHETIC.tenantA) });
    expect(await json(meAfterStepUp)).toMatchObject({ hasMfa: true, stepUpActive: true });
  });

  it('d) enforces idle session timeout: 30m for sensitive roles, 8h for non-sensitive roles (NFR-SEC-03)', async () => {
    const adminCookie = await signInMfa(h, idleAdminUser);
    const adminSessionId = await getSessionId(h.base, adminCookie);
    expect((await fetch(`${h.base}/v1/me`, { headers: as(adminCookie, SYNTHETIC.tenantA) })).status).toBe(200);

    await withRawClientForTests(h.urls.auth, async (c) => {
      await c.query(
        `update core_iam.session_security set last_activity_at = now() - interval '31 minutes' where session_id = $1`,
        [adminSessionId],
      );
    });

    const expiredAdmin = await fetch(`${h.base}/v1/me`, { headers: as(adminCookie, SYNTHETIC.tenantA) });
    expect(expiredAdmin.status).toBe(401);
    expect((await json(expiredAdmin)).code).toBe('auth.session_idle_expired');

    const guardCookie = await signIn(h.base, idleGuardianUser);
    const guardSessionId = await getSessionId(h.base, guardCookie);

    await withRawClientForTests(h.urls.auth, async (c) => {
      await c.query(
        `update core_iam.session_security set last_activity_at = now() - interval '45 minutes' where session_id = $1`,
        [guardSessionId],
      );
    });
    const guard45m = await fetch(`${h.base}/v1/me`, { headers: as(guardCookie, SYNTHETIC.tenantA) });
    expect(guard45m.status).toBe(200);

    await withRawClientForTests(h.urls.auth, async (c) => {
      await c.query(
        `update core_iam.session_security set last_activity_at = now() - interval '8 hours 5 minutes' where session_id = $1`,
        [guardSessionId],
      );
    });
    const guard8h5m = await fetch(`${h.base}/v1/me`, { headers: as(guardCookie, SYNTHETIC.tenantA) });
    expect(guard8h5m.status).toBe(401);
    expect((await json(guard8h5m)).code).toBe('auth.session_idle_expired');
  });

  it('e) enforces next-request revocation, self-suspend block (403), non-member (404), and last-admin lockout (422)', async () => {
    const stepUpAdmin = await fetch(`${h.base}/v1/iam/step-up`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ password: USERS.a.password }),
    });
    expect(stepUpAdmin.status).toBe(200);

    // Self-suspend blocked (403)
    const selfSuspend = await fetch(`${h.base}/v1/iam/accounts/${adminUserId}/suspend`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ reason: 'Cannot self suspend' }),
    });
    expect(selfSuspend.status).toBe(403);

    // Non-member suspend returns 404
    const nonMemberSuspend = await fetch(`${h.base}/v1/iam/accounts/nonexistent-user-id/suspend`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ reason: 'Non member check' }),
    });
    expect(nonMemberSuspend.status).toBe(404);

    // Suspending the LAST active admin (USERS.a) via RT-03 fails with 422 (iam.last_admin_lockout)
    const rt03Cookie = await signInMfa(h, rt03User);
    const rt03StepUp = await fetch(`${h.base}/v1/iam/step-up`, {
      method: 'POST',
      headers: as(rt03Cookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ password: rt03User.password }),
    });
    expect(rt03StepUp.status).toBe(200);

    const lastAdminAttempt = await fetch(`${h.base}/v1/iam/accounts/${adminUserId}/suspend`, {
      method: 'POST',
      headers: as(rt03Cookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ reason: 'Last admin lockout check' }),
    });
    expect(lastAdminAttempt.status).toBe(422);
    expect((await json(lastAdminAttempt)).code).toBe('iam.last_admin_lockout');

    // Target user holds an active valid session cookie before suspension
    const targetCookie = await signInMfa(h, suspendTargetUser);
    expect((await fetch(`${h.base}/v1/me`, { headers: as(targetCookie, SYNTHETIC.tenantA) })).status).toBe(200);

    const suspendOk = await fetch(`${h.base}/v1/iam/accounts/${suspendTargetId}/suspend`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ reason: 'Policy violation test' }),
    });
    expect(suspendOk.status).toBe(200);
    expect(await json(suspendOk)).toEqual({ userId: suspendTargetId, status: 'suspended' });

    // Next-request revocation: already-issued cookie fails immediately on very next request
    const nextReq = await fetch(`${h.base}/v1/me`, { headers: as(targetCookie, SYNTHETIC.tenantA) });
    expect(nextReq.status).toBe(401);
  });

  it('f) manages Guardian Assurance Level (GAL-0..3) with step-up and non-disclosure 404 for sibling/non-member', async () => {
    const guardianCookie = await signIn(h.base, guardianUser);
    const me0 = await fetch(`${h.base}/v1/me`, { headers: as(guardianCookie, SYNTHETIC.tenantA) });
    expect(me0.status).toBe(200);
    expect((await json(me0)).assuranceLevel).toBe(0);

    await fetch(`${h.base}/v1/iam/step-up`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ password: USERS.a.password }),
    });

    const upgrade = await fetch(`${h.base}/v1/iam/guardians/${guardianUserId}/assurance`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ assuranceLevel: 2, evidenceRef: 'DOC-REG-001' }),
    });
    expect(upgrade.status).toBe(200);
    expect(await json(upgrade)).toEqual({ userId: guardianUserId, assuranceLevel: 2 });

    const me2 = await fetch(`${h.base}/v1/me`, { headers: as(guardianCookie, SYNTHETIC.tenantA) });
    expect((await json(me2)).assuranceLevel).toBe(2);

    // Sibling campus admin and non-member receive 404 (non-disclosure)
    const adminBCookie = await signInMfa(h, adminBUser);
    await fetch(`${h.base}/v1/iam/step-up`, {
      method: 'POST',
      headers: as(adminBCookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ password: adminBUser.password }),
    });
    const siblingUpgrade = await fetch(`${h.base}/v1/iam/guardians/${guardianUserId}/assurance`, {
      method: 'POST',
      headers: as(adminBCookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ assuranceLevel: 3, evidenceRef: 'DOC-SIB-001' }),
    });
    expect(siblingUpgrade.status).toBe(404);

    const nonMemberUpgrade = await fetch(`${h.base}/v1/iam/guardians/nonexistent-guardian/assurance`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ assuranceLevel: 1, evidenceRef: 'DOC-NONE-001' }),
    });
    expect(nonMemberUpgrade.status).toBe(404);
  });

  it('g) enforces branch-scoped Identity Documents (F1), cross-branch RT-13 safeguarding view with audit, and zero existence oracle (AZ-11)', async () => {
    const registrarCookie = await signInMfa(h, registrarUser);
    const createRes = await fetch(`${h.base}/v1/identity-documents`, {
      method: 'POST',
      headers: as(registrarCookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({
        personId: newId(),
        schoolId: SCHOOLS.a,
        docType: 'national_id',
        number: '784-1990-1234567-1',
      }),
    });
    expect(createRes.status).toBe(201);
    const created = await json(createRes);
    sharedIdentityDocId = created.id;
    expect(created.numberPlaintext).toBeUndefined();
    expect(typeof created.numberMasked).toBe('string');

    // RT-02 (School A admin) reads masked (200), cannot view full (403)
    const maskedRead = await fetch(`${h.base}/v1/identity-documents/${sharedIdentityDocId}`, {
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA),
    });
    expect(maskedRead.status).toBe(200);
    const maskedBody = await json(maskedRead);
    expect(maskedBody.numberMasked).toBeDefined();
    expect(maskedBody.numberPlaintext).toBeUndefined();

    await fetch(`${h.base}/v1/iam/step-up`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ password: USERS.a.password }),
    });
    const rt02Full = await fetch(`${h.base}/v1/identity-documents/${sharedIdentityDocId}/view-full`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA),
    });
    expect(rt02Full.status).toBe(403);

    // RT-15 cannot view full without step-up (403), succeeds after step-up (200)
    const registrarNoStepUp = await fetch(`${h.base}/v1/identity-documents/${sharedIdentityDocId}/view-full`, {
      method: 'POST',
      headers: as(registrarCookie, SYNTHETIC.tenantA),
    });
    expect(registrarNoStepUp.status).toBe(403);

    await fetch(`${h.base}/v1/iam/step-up`, {
      method: 'POST',
      headers: as(registrarCookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ password: registrarUser.password }),
    });
    const registrarFull = await fetch(`${h.base}/v1/identity-documents/${sharedIdentityDocId}/view-full`, {
      method: 'POST',
      headers: as(registrarCookie, SYNTHETIC.tenantA),
    });
    expect(registrarFull.status).toBe(200);
    expect((await json(registrarFull)).numberPlaintext).toBe('784-1990-1234567-1');

    // Sibling campus B admin gets 404 identical to nonexistent UUID
    const adminBCookie = await signInMfa(h, adminBUser);
    const siblingRead = await fetch(`${h.base}/v1/identity-documents/${sharedIdentityDocId}`, {
      headers: as(adminBCookie, SYNTHETIC.tenantA),
    });
    expect(siblingRead.status).toBe(404);
    const missingRead = await fetch(`${h.base}/v1/identity-documents/${newId()}`, {
      headers: as(adminBCookie, SYNTHETIC.tenantA),
    });
    expect(missingRead.status).toBe(404);

    // F1 Cross-Branch Safeguarding: RT-13 on School B views School A's doc after MFA + Step-Up
    const safeguardCookie = await signInMfa(h, safeguardingBUser);
    await fetch(`${h.base}/v1/iam/step-up`, {
      method: 'POST',
      headers: as(safeguardCookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ password: safeguardingBUser.password }),
    });
    const safeguardView = await fetch(`${h.base}/v1/identity-documents/${sharedIdentityDocId}/safeguarding-view`, {
      method: 'POST',
      headers: as(safeguardCookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ reason: 'Cross-branch urgent safeguarding verification' }),
    });
    expect(safeguardView.status).toBe(200);
    expect((await json(safeguardView)).numberPlaintext).toBe('784-1990-1234567-1');

    // Verify audit row recorded
    const adminDb = createDatabase({ url: h.urls.migrator, max: 1 });
    const auditCount = await adminDb.withTenant(SYNTHETIC.tenantA, async (tx) => {
      const r = await tx.execute<{ c: string }>(sql`
        select count(*)::text as c
        from core_audit.audit_log
        where action = 'identity_document.safeguarding.cross_branch_viewed'
          and subject = ${sharedIdentityDocId}
      `);
      return Number(r.rows[0]?.c ?? 0);
    });
    await adminDb.close();
    expect(auditCount).toBeGreaterThanOrEqual(1);

    // Non-RT-13 (RT-02 and guardian) receive 403 on BOTH existing and nonexistent IDs on safeguarding-view
    const guardianCookie = await signIn(h.base, guardianUser);
    for (const actorCookie of [adminMfaCookieA, guardianCookie]) {
      for (const targetId of [sharedIdentityDocId, newId()]) {
        const denied = await fetch(`${h.base}/v1/identity-documents/${targetId}/safeguarding-view`, {
          method: 'POST',
          headers: as(actorCookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
          body: JSON.stringify({ reason: 'Unauthorized attempt check' }),
        });
        expect(denied.status).toBe(403);
      }
    }

    // Cross-tenant safeguarding-view returns 404
    const safeguardTBCookie = await signInMfa(h, safeguardingTenantBUser);
    await fetch(`${h.base}/v1/iam/step-up`, {
      method: 'POST',
      headers: as(safeguardTBCookie, SYNTHETIC.tenantB, { 'content-type': 'application/json' }),
      body: JSON.stringify({ password: safeguardingTenantBUser.password }),
    });
    const crossTenantSafeguard = await fetch(`${h.base}/v1/identity-documents/${sharedIdentityDocId}/safeguarding-view`, {
      method: 'POST',
      headers: as(safeguardTBCookie, SYNTHETIC.tenantB, { 'content-type': 'application/json' }),
      body: JSON.stringify({ reason: 'Cross-tenant isolation check' }),
    });
    expect(crossTenantSafeguard.status).toBe(404);
  });

  it('h) enforces Support Access Grants (FS-TRU-06): 72h cap, Vault/wellbeing exclusion, module scope, and instant revocation', async () => {
    const supportCookie = await signInMfa(h, supportUser);

    // Before grant -> 403
    const beforeGrant = await fetch(`${h.base}/v1/schools/${SCHOOLS.a}/settings/effective`, {
      headers: as(supportCookie, SYNTHETIC.tenantA),
    });
    expect(beforeGrant.status).toBe(403);

    await fetch(`${h.base}/v1/iam/step-up`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ password: USERS.a.password }),
    });

    // Reject durationHours > 72 and Vault/wellbeing module
    const overCap = await fetch(`${h.base}/v1/trust/support-access`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ supportUserId, modules: ['config'], durationHours: 73, reason: 'Over cap test' }),
    });
    expect(overCap.status).toBe(422);

    const forbiddenModule = await fetch(`${h.base}/v1/trust/support-access`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ supportUserId, modules: ['wellbeing'], durationHours: 4, reason: 'Vault denied test' }),
    });
    expect(forbiddenModule.status).toBe(422);

    // S2-H1: Array literal injection smuggling 'wellbeing' inside free-text elements must be rejected (422) with zero DB insert.
    const injectedModule = await fetch(`${h.base}/v1/trust/support-access`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({
        supportUserId,
        modules: ['a\\', ',wellbeing,\\', 'b'],
        durationHours: 4,
        reason: 'Array literal injection guard check',
      }),
    });
    expect(injectedModule.status).toBe(422);
    const injDb = createDatabase({ url: h.urls.migrator, max: 1 });
    const injCount = await injDb.withTenant(SYNTHETIC.tenantA, async (tx) => {
      const r = await tx.execute<{ c: string }>(
        sql`select count(*)::text as c from core_tenancy.support_access_grants where reason = 'Array literal injection guard check'`,
      );
      return Number(r.rows[0]?.c ?? 0);
    });
    await injDb.close();
    expect(injCount).toBe(0);

    // Valid grant for ['config'], 4h -> 201
    const createGrant = await fetch(`${h.base}/v1/trust/support-access`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ supportUserId, modules: ['config'], durationHours: 4, reason: 'Support ticket SYN-42' }),
    });
    expect(createGrant.status).toBe(201);
    const grant = await json(createGrant);
    expect(grant.status).toBe('active');

    // RT-P2 can read config route (200) while hub route (/v1/files) remains 403
    const configAllowed = await fetch(`${h.base}/v1/schools/${SCHOOLS.a}/settings/effective`, {
      headers: as(supportCookie, SYNTHETIC.tenantA),
    });
    expect(configAllowed.status).toBe(200);

    const form = new FormData();
    form.append('file', new Blob([new Uint8Array([1, 2, 3])], { type: 'application/pdf' }), 'support-denied.pdf');
    const hubDenied = await fetch(`${h.base}/v1/files`, {
      method: 'POST',
      headers: as(supportCookie, SYNTHETIC.tenantA),
      body: form,
    });
    expect(hubDenied.status).toBe(403);

    // Admin lists active support grants
    const listRes = await fetch(`${h.base}/v1/trust/support-access`, {
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA),
    });
    expect(listRes.status).toBe(200);
    const listBody = await json(listRes);
    expect(listBody.grants.some((g: { id: string; status: string }) => g.id === grant.id && g.status === 'active')).toBe(true);

    // Revoke immediately -> RT-P2 gets 403 on very next request
    const revokeRes = await fetch(`${h.base}/v1/trust/support-access/${grant.id}/revoke`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA),
    });
    expect(revokeRes.status).toBe(200);
    expect((await json(revokeRes)).status).toBe('revoked');

    const afterRevoke = await fetch(`${h.base}/v1/schools/${SCHOOLS.a}/settings/effective`, {
      headers: as(supportCookie, SYNTHETIC.tenantA),
    });
    expect(afterRevoke.status).toBe(403);
  });

  it('i) enforces R3 F1 multi-membership deterministic non-disclosure (404) and GET /v1/trust/audit/verify roles', async () => {
    const dualCookie = await signInMfa(h, dualCampusUser);
    const docRead = await fetch(`${h.base}/v1/identity-documents/${sharedIdentityDocId}`, {
      headers: as(dualCookie, SYNTHETIC.tenantA),
    });
    expect(docRead.status).toBe(404);
    const missingRead = await fetch(`${h.base}/v1/identity-documents/${newId()}`, {
      headers: as(dualCookie, SYNTHETIC.tenantA),
    });
    expect(missingRead.status).toBe(404);

    for (const user of [rt01User, rt21User, rt22User]) {
      const c = await signInMfa(h, user);
      const verifyRes = await fetch(`${h.base}/v1/trust/audit/verify`, {
        headers: as(c, SYNTHETIC.tenantA),
      });
      expect(verifyRes.status).toBe(200);
      expect(await json(verifyRes)).toMatchObject({ valid: true, brokenAtSeq: null });
    }

    const guardCookie = await signIn(h.base, guardianUser);
    const guardVerify = await fetch(`${h.base}/v1/trust/audit/verify`, {
      headers: as(guardCookie, SYNTHETIC.tenantA),
    });
    expect(guardVerify.status).toBe(403);
  });

  it('j) S2-B1: blocks MFA re-enrollment & takeover from password-only sessions while preserving owner factor and step-up rotation', async () => {
    const now = Date.now();
    const ownerCookie1 = await signIn(h.base, mfaTakeoverUser);
    const initialEnroll = await fetch(`${h.base}/v1/iam/mfa/enroll`, {
      method: 'POST',
      headers: as(ownerCookie1, SYNTHETIC.tenantA),
    });
    expect(initialEnroll.status).toBe(200);
    const { secret: origSecret } = (await json(initialEnroll)) as { secret: string };

    const initialVerify = await fetch(`${h.base}/v1/iam/mfa/verify`, {
      method: 'POST',
      headers: as(ownerCookie1, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ code: generateTotp(origSecret, now - 30_000) }),
    });
    expect(initialVerify.status).toBe(200);

    // Password-only session for an account that ALREADY has TOTP enabled:
    const attackerCookie = await signIn(h.base, mfaTakeoverUser);
    const meAttacker = await json(await fetch(`${h.base}/v1/me`, { headers: as(attackerCookie, SYNTHETIC.tenantA) }));
    const sensitiveDenied = await fetch(`${h.base}/v1/authz/explain`, {
      method: 'POST',
      headers: as(attackerCookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({
        targetUserId: meAttacker.userId,
        resourceType: 'tenancy.student',
        action: 'tenancy.student.view',
      }),
    });
    expect(sensitiveDenied.status).toBe(403);

    // Must be rejected with 403 on mfa/enroll.
    const takeoverEnroll = await fetch(`${h.base}/v1/iam/mfa/enroll`, {
      method: 'POST',
      headers: as(attackerCookie, SYNTHETIC.tenantA),
    });
    expect(takeoverEnroll.status).toBe(403);

    // Attacker trying mfa/verify with arbitrary secret must fail (422) and session stays hasMfa: false.
    const takeoverVerify = await fetch(`${h.base}/v1/iam/mfa/verify`, {
      method: 'POST',
      headers: as(attackerCookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ code: generateTotp('JBSWY3DPEHPK3PXP', now) }),
    });
    expect(takeoverVerify.status).toBe(422);
    const meStillNoMfa = await json(await fetch(`${h.base}/v1/me`, { headers: as(attackerCookie, SYNTHETIC.tenantA) }));
    expect(meStillNoMfa.hasMfa).toBe(false);

    // Legitimate owner's original secret still works (200) and completes step-up + authorized rotation.
    const ownerCookie2 = await signIn(h.base, mfaTakeoverUser);
    const ownerVerify = await fetch(`${h.base}/v1/iam/mfa/verify`, {
      method: 'POST',
      headers: as(ownerCookie2, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ code: generateTotp(origSecret, now) }),
    });
    expect(ownerVerify.status).toBe(200);

    const ownerStepUp = await fetch(`${h.base}/v1/iam/step-up`, {
      method: 'POST',
      headers: as(ownerCookie2, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ totpCode: generateTotp(origSecret, now + 30_000) }),
    });
    expect(ownerStepUp.status).toBe(200);

    const rotateEnroll = await fetch(`${h.base}/v1/iam/mfa/enroll`, {
      method: 'POST',
      headers: as(ownerCookie2, SYNTHETIC.tenantA),
    });
    expect(rotateEnroll.status).toBe(200);
    const { secret: rotatedSecret } = (await json(rotateEnroll)) as { secret: string };
    expect(rotatedSecret).not.toBe(origSecret);

    const rotateVerify = await fetch(`${h.base}/v1/iam/mfa/verify`, {
      method: 'POST',
      headers: as(ownerCookie2, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ code: generateTotp(rotatedSecret, now) }),
    });
    expect(rotateVerify.status).toBe(200);
  });

  it('k) S2-B2: suspension is bounded to caller tenant + campus scope without locking out Tenant B or sibling campuses', async () => {
    const targetTenantBCookie = await signIn(h.base, multiTenantUser);
    expect((await fetch(`${h.base}/v1/me`, { headers: as(targetTenantBCookie, SYNTHETIC.tenantB) })).status).toBe(200);

    const stepUpA = await fetch(`${h.base}/v1/iam/step-up`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ password: USERS.a.password }),
    });
    expect(stepUpA.status).toBe(200);

    // Campus A admin (USERS.a, scope C) suspends multiTenantUser in Tenant A -> 200.
    const suspendInA = await fetch(`${h.base}/v1/iam/accounts/${multiTenantUserId}/suspend`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ reason: 'Campus A scoped suspension' }),
    });
    expect(suspendInA.status).toBe(200);

    // Target's existing AND fresh sessions in Tenant B remain valid (200).
    expect((await fetch(`${h.base}/v1/me`, { headers: as(targetTenantBCookie, SYNTHETIC.tenantB) })).status).toBe(200);
    const freshTenantBCookie = await signIn(h.base, multiTenantUser);
    expect((await fetch(`${h.base}/v1/me`, { headers: as(freshTenantBCookie, SYNTHETIC.tenantB) })).status).toBe(200);

    // Inside Tenant A: Campus A membership is suspended while sibling Campus B membership remains active.
    const adminDb = createDatabase({ url: h.urls.migrator, max: 1 });
    const statuses = await adminDb.withTenant(SYNTHETIC.tenantA, async (tx) => {
      const r = await tx.execute<{ school_id: string; status: string }>(
        sql`select school_id, status from core_tenancy.memberships where user_id = ${multiTenantUserId} order by id asc`,
      );
      return r.rows;
    });
    expect(statuses.find((r) => r.school_id === SCHOOLS.a)?.status).toBe('suspended');
    expect(statuses.find((r) => r.school_id === schoolBInTenantA)?.status).toBe('active');

    // Campus A admin trying to suspend a user who ONLY belongs to sibling Campus B gets 404 (non-disclosure).
    const siblingOnlySuspend = await fetch(`${h.base}/v1/iam/accounts/${campusBOnlyUserId}/suspend`, {
      method: 'POST',
      headers: as(adminMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ reason: 'Out-of-campus attempt' }),
    });
    expect(siblingOnlySuspend.status).toBe(404);

    const campusBStatus = await adminDb.withTenant(SYNTHETIC.tenantA, async (tx) => {
      const r = await tx.execute<{ status: string }>(
        sql`select status from core_tenancy.memberships where user_id = ${campusBOnlyUserId} and school_id = ${schoolBInTenantA}`,
      );
      return r.rows[0]?.status;
    });
    await adminDb.close();
    expect(campusBStatus).toBe('active');
  });
});
