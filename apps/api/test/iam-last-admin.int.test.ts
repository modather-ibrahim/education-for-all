import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, sql } from '@pc/db';
import { newId } from '@pc/ports';
import { generateTotpCode } from '../src/auth/totp.js';
import { signIn, startApi, type ApiHarness } from './harness.js';

/**
 * F-M4 (MS-01 S2 cold review R2) / T100 §10 DI-11: "no deny/lock may lock out the last administrator".
 * The last-admin guard of POST /v1/iam/accounts/:userId/suspend must classify administrators by their
 * role TEMPLATE (RT-01 group admin, RT-02 school admin) via resolveTemplateId, whatever string is stored
 * in core_tenancy.memberships.role (aliases 'tenant_admin' -> RT-01, 'school_admin' -> RT-02, or the
 * template ids themselves). Each case runs in its own synthetic tenant so cases cannot influence each other.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- assertions inspect untyped JSON
const json = (r: Response): Promise<any> => r.json();
const as = (cookie: string, tenant: string, extra: Record<string, string> = {}) => ({
  cookie,
  'x-tenant-id': tenant,
  ...extra,
});

interface AdminSpec {
  readonly role: string;
  /** true: membership bound to the tenant's school; false: school_id null (tenant-wide row). */
  readonly schoolScoped: boolean;
}

interface CaseTenant {
  readonly tenantId: string;
  readonly schoolId: string;
  readonly techCookie: string;
  readonly targetUserId: string;
  readonly targetMembershipId: string;
}

describe('F-M4 / DI-11: last-admin guard classifies administrators by role template (profile: test)', () => {
  let h: ApiHarness;

  beforeAll(async () => {
    h = await startApi();
  });

  afterAll(async () => {
    await h?.stop();
  });

  /**
   * Provisions an isolated synthetic tenant with:
   *  - one target administrator (stored role string under test),
   *  - optional additional administrators,
   *  - a tech admin stored as 'tech_admin' (RT-03, tenant-wide iam.account.suspend) that completes
   *    real TOTP enrolment (code at step -1) and TOTP step-up (code at step 0) over HTTP.
   */
  async function provisionCase(label: string, target: AdminSpec, extraAdmins: readonly AdminSpec[] = []): Promise<CaseTenant> {
    const tenantId = newId();
    const schoolId = newId();
    const code = `lastadm-${label}`;

    const targetUserId = await h.auth.createUserWithPassword({
      email: `target.${label}@synthetic.test`,
      password: `synthetic-password-target-${label}`,
      name: `Target Admin ${label}`,
    });
    const extraUserIds: string[] = [];
    for (const [i] of extraAdmins.entries()) {
      extraUserIds.push(
        await h.auth.createUserWithPassword({
          email: `extra${i}.${label}@synthetic.test`,
          password: `synthetic-password-extra${i}-${label}`,
          name: `Extra Admin ${i} ${label}`,
        }),
      );
    }
    const techUser = {
      email: `tech.${label}@synthetic.test`,
      password: `synthetic-password-tech-${label}`,
      name: `Tech Admin ${label}`,
    };
    const techUserId = await h.auth.createUserWithPassword(techUser);

    const targetMembershipId = newId();
    const adminDb = createDatabase({ url: h.urls.migrator, max: 1 });
    try {
      await adminDb.withTenant(tenantId, async (tx) => {
        await tx.execute(sql`insert into core_tenancy.tenants (tenant_id, code, subdomain, name_ar, name_en, country_profile, region, created_by)
          values (${tenantId}, ${code}, ${code}, ${'مدارس اصطناعية ' + label}, ${'Synthetic ' + label}, 'UAE', 'local', 'test')`);
        await tx.execute(sql`insert into core_tenancy.tenant_directory (tenant_id, subdomain, country_profile, region)
          values (${tenantId}, ${code}, 'UAE', 'local')`);
        await tx.execute(sql`insert into core_tenancy.schools (tenant_id, id, name_ar, name_en, curriculum_profile, created_by)
          values (${tenantId}, ${schoolId}, ${'مدرسة اصطناعية ' + label}, ${'Synthetic School ' + label}, 'SD', 'test')`);
        await tx.execute(sql`insert into core_tenancy.memberships (tenant_id, id, user_id, role, school_id, created_by)
          values (${tenantId}, ${targetMembershipId}, ${targetUserId}, ${target.role}, ${target.schoolScoped ? schoolId : null}, 'test')`);
        for (const [i, extra] of extraAdmins.entries()) {
          await tx.execute(sql`insert into core_tenancy.memberships (tenant_id, id, user_id, role, school_id, created_by)
            values (${tenantId}, ${newId()}, ${extraUserIds[i]!}, ${extra.role}, ${extra.schoolScoped ? schoolId : null}, 'test')`);
        }
        // Tech admin (RT-03 via the 'tech_admin' alias): tenant-wide holder of iam.account.suspend, not an administrator.
        await tx.execute(sql`insert into core_tenancy.memberships (tenant_id, id, user_id, role, school_id, created_by)
          values (${tenantId}, ${newId()}, ${techUserId}, 'tech_admin', null, 'test')`);
      });
    } finally {
      await adminDb.close();
    }

    // Real TOTP MFA enrolment + verification (step -1), then TOTP step-up (step 0). Never larger offsets.
    const techCookie = await signIn(h.base, techUser);
    const enroll = await fetch(`${h.base}/v1/iam/mfa/enroll`, { method: 'POST', headers: as(techCookie, tenantId) });
    expect([200, 201]).toContain(enroll.status);
    const { secret } = (await json(enroll)) as { secret: string };

    const verify = await fetch(`${h.base}/v1/iam/mfa/verify`, {
      method: 'POST',
      headers: as(techCookie, tenantId, { 'content-type': 'application/json' }),
      body: JSON.stringify({ code: generateTotpCode(secret, Date.now(), -1) }),
    });
    expect(verify.status).toBe(200);
    expect(await json(verify)).toMatchObject({ mfaVerified: true });

    const stepUp = await fetch(`${h.base}/v1/iam/step-up`, {
      method: 'POST',
      headers: as(techCookie, tenantId, { 'content-type': 'application/json' }),
      body: JSON.stringify({ totpCode: generateTotpCode(secret, Date.now(), 0) }),
    });
    expect(stepUp.status).toBe(200);

    const me = await fetch(`${h.base}/v1/me`, { headers: as(techCookie, tenantId) });
    expect(me.status).toBe(200);
    expect(await json(me)).toMatchObject({ tenantId, hasMfa: true, stepUpActive: true });

    return { tenantId, schoolId, techCookie, targetUserId, targetMembershipId };
  }

  async function membershipStatus(tenantId: string, membershipId: string): Promise<string | undefined> {
    const adminDb = createDatabase({ url: h.urls.migrator, max: 1 });
    try {
      return await adminDb.withTenant(tenantId, async (tx) => {
        const rows = (
          await tx.execute<{ status: string }>(
            sql`select status from core_tenancy.memberships where id = ${membershipId}::uuid`,
          )
        ).rows;
        return rows[0]?.status;
      });
    } finally {
      await adminDb.close();
    }
  }

  async function suspend(c: CaseTenant, reason: string): Promise<Response> {
    return fetch(`${h.base}/v1/iam/accounts/${c.targetUserId}/suspend`, {
      method: 'POST',
      headers: as(c.techCookie, c.tenantId, { 'content-type': 'application/json' }),
      body: JSON.stringify({ reason }),
    });
  }

  it("1) refuses (422 iam.last_admin_lockout) suspending the sole administrator stored as alias 'tenant_admin' (RT-01)", async () => {
    const c = await provisionCase('alias01', { role: 'tenant_admin', schoolScoped: false });
    expect(await membershipStatus(c.tenantId, c.targetMembershipId)).toBe('active');

    const res = await suspend(c, 'DI-11 sole tenant_admin alias check');
    expect(res.status).toBe(422);
    expect((await json(res)).code).toBe('iam.last_admin_lockout');

    expect(await membershipStatus(c.tenantId, c.targetMembershipId)).toBe('active');
  });

  it("2) refuses (422 iam.last_admin_lockout) suspending the sole administrator stored as template id 'RT-01'", async () => {
    const c = await provisionCase('tpl01', { role: 'RT-01', schoolScoped: false });

    const res = await suspend(c, 'DI-11 sole RT-01 check');
    expect(res.status).toBe(422);
    expect((await json(res)).code).toBe('iam.last_admin_lockout');

    expect(await membershipStatus(c.tenantId, c.targetMembershipId)).toBe('active');
  });

  it("3) refuses (422 iam.last_admin_lockout) suspending the sole school administrator stored as template id 'RT-02'", async () => {
    const c = await provisionCase('tpl02', { role: 'RT-02', schoolScoped: true });

    const res = await suspend(c, 'DI-11 sole RT-02 check');
    expect(res.status).toBe(422);
    expect((await json(res)).code).toBe('iam.last_admin_lockout');

    expect(await membershipStatus(c.tenantId, c.targetMembershipId)).toBe('active');
  });

  it("4) positive control: suspends a 'tenant_admin' administrator (200) when another active 'school_admin' remains", async () => {
    const c = await provisionCase('ctrl', { role: 'tenant_admin', schoolScoped: false }, [{ role: 'school_admin', schoolScoped: true }]);

    const res = await suspend(c, 'DI-11 positive control with second admin');
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ userId: c.targetUserId, status: 'suspended' });

    expect(await membershipStatus(c.tenantId, c.targetMembershipId)).toBe('suspended');
  });
});
