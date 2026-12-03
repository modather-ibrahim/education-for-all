import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, sql } from '@pc/db';
import { newId } from '@pc/ports';
import { SYNTHETIC } from '@pc/testkit';
import { SCHOOLS, signIn, signInMfa, startApi, USERS, type ApiHarness } from './harness.js';

let h: ApiHarness;
let mfaCookieA: string;
let noMfaCookieA: string;
let schoolBInTenantA: string;
let dualReadOnlyCookie: string;
let guardianCookie: string;
let guardianUserId: string;
let auditorCookieA: string;
let adminBCookieInTenantA: string;

const as = (cookie: string, tenant: string, extra: Record<string, string> = {}) => ({ cookie, 'x-tenant-id': tenant, ...extra });
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- assertions inspect untyped JSON
const json = (r: Response): Promise<any> => r.json();

beforeAll(async () => {
  h = await startApi();
  noMfaCookieA = await signIn(h.base, USERS.a);
  mfaCookieA = await signInMfa(h, USERS.a);

  const dualUser = { email: 'dual.ro@synthetic.test', password: 'synthetic-password-dual', name: 'Dual ReadOnly' };
  const dualUserId = await h.auth.createUserWithPassword(dualUser);
  guardianUserId = await h.auth.createUserWithPassword({
    email: 'guardian@synthetic.test',
    password: 'synthetic-password-guard',
    name: 'Synthetic Guardian',
  });
  const auditorUser = { email: 'auditor.rt22@synthetic.test', password: 'synthetic-password-auditor', name: 'Synthetic Auditor' };
  const auditorUserId = await h.auth.createUserWithPassword(auditorUser);
  const adminBUser = { email: 'campus.b.admin@synthetic.test', password: 'synthetic-password-adminb', name: 'Campus B Admin' };
  const adminBUserId = await h.auth.createUserWithPassword(adminBUser);

  const admin = createDatabase({ url: h.urls.migrator, max: 1 });
  schoolBInTenantA = newId();
  await admin.withTenant(SYNTHETIC.tenantA, async (tx) => {
    await tx.execute(sql`insert into core_tenancy.schools (tenant_id, id, name_ar, name_en, curriculum_profile, created_by)
      values (${SYNTHETIC.tenantA}, ${schoolBInTenantA}, 'مدرسة ثانية', 'Second Campus', 'SD', 'test')`);
    await tx.execute(sql`insert into core_tenancy.memberships (tenant_id, id, user_id, role, school_id, created_by)
      values (${SYNTHETIC.tenantA}, ${newId()}, ${dualUserId}, 'school_admin', ${SCHOOLS.a}, 'test'),
             (${SYNTHETIC.tenantA}, ${newId()}, ${dualUserId}, 'RT-O1', ${SCHOOLS.a}, 'test'),
             (${SYNTHETIC.tenantA}, ${newId()}, ${guardianUserId}, 'guardian', ${SCHOOLS.a}, 'test'),
             (${SYNTHETIC.tenantA}, ${newId()}, ${auditorUserId}, 'RT-22', ${SCHOOLS.a}, 'test'),
             (${SYNTHETIC.tenantA}, ${newId()}, ${adminBUserId}, 'school_admin', ${schoolBInTenantA}, 'test')`);
  });
  await admin.close();

  dualReadOnlyCookie = await signInMfa(h, dualUser);
  guardianCookie = await signIn(h.base, { email: 'guardian@synthetic.test', password: 'synthetic-password-guard' });
  auditorCookieA = await signInMfa(h, auditorUser);
  adminBCookieInTenantA = await signInMfa(h, adminBUser);
});

afterAll(async () => {
  await h?.stop();
});

describe('AuthzGuard & /v1/authz/* real PostgreSQL integration probes (B1-B5, H2-H4)', () => {
  it('Probe B1: password-only session without MFA is denied (403) and step-up actions are denied without step-up', async () => {
    const noMfaSchools = await fetch(`${h.base}/v1/schools/${SCHOOLS.a}/settings/effective`, {
      headers: as(noMfaCookieA, SYNTHETIC.tenantA),
    });
    expect(noMfaSchools.status).toBe(403);

    const noMfaExplain = await fetch(`${h.base}/v1/authz/explain`, {
      method: 'POST',
      headers: as(noMfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ targetUserId: guardianUserId, resourceType: 'tenancy.student', action: 'tenancy.student.view' }),
    });
    expect(noMfaExplain.status).toBe(403);

    const meRes = await fetch(`${h.base}/v1/me`, { headers: as(mfaCookieA, SYNTHETIC.tenantA) });
    const me = await json(meRes);

    for (const action of ['iam.account.reset_mfa', 'authz.role.create', 'trust.support_access.approve']) {
      const exp = await fetch(`${h.base}/v1/authz/explain`, {
        method: 'POST',
        headers: as(mfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
        body: JSON.stringify({ targetUserId: me.userId, resourceType: action.split('.').slice(0, 2).join('.'), action }),
      });
      expect(exp.status).toBe(200);
      const body = await json(exp);
      expect(body.allowed).toBe(false);
      expect(body.primaryReasonCode).toBe('STEP_UP_REQUIRED');
    }

    const viewFull = await fetch(`${h.base}/v1/authz/explain`, {
      method: 'POST',
      headers: as(mfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ targetUserId: me.userId, resourceType: 'tenancy.identity_document', action: 'tenancy.identity_document.view_full' }),
    });
    expect(viewFull.status).toBe(200);
    expect((await json(viewFull)).allowed).toBe(false);
  });

  it('Probe B2 & R3: sibling school and nonexistent school return identical 404 (no intra-tenant existence oracle)', async () => {
    const ownOk = await fetch(`${h.base}/v1/schools/${SCHOOLS.a}/settings/effective`, {
      headers: as(mfaCookieA, SYNTHETIC.tenantA),
    });
    expect(ownOk.status).toBe(200);

    const siblingSchool = await fetch(`${h.base}/v1/schools/${schoolBInTenantA}/settings/effective`, {
      headers: as(mfaCookieA, SYNTHETIC.tenantA),
    });
    expect(siblingSchool.status).toBe(404);
    expect((await json(siblingSchool)).code).toBe('resource.not_found');

    const missingSchool = await fetch(`${h.base}/v1/schools/${newId()}/settings/effective`, {
      headers: as(mfaCookieA, SYNTHETIC.tenantA),
    });
    expect(missingSchool.status).toBe(404);
    expect((await json(missingSchool)).code).toBe('resource.not_found');
  });

  it('Probe R1, R2 & R3: RT-22 auditor and sibling-campus admin cannot access School A certificates, with zero existence oracle', async () => {
    const createRes = await fetch(`${h.base}/v1/documents/certificates`, {
      method: 'POST',
      headers: as(mfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ studentNameAr: 'طالبة شهادة', studentNameEn: 'Certificate Student', gradeAr: 'الأول', locale: 'ar' }),
    });
    expect(createRes.status).toBe(202);
    const { id: docId } = await json(createRes);

    // Owner on School A can inspect status of own school's document (200)
    const ownStatus = await fetch(`${h.base}/v1/documents/${docId}`, { headers: as(mfaCookieA, SYNTHETIC.tenantA) });
    expect(ownStatus.status).toBe(200);

    // R1: RT-22 Auditor/Inspector cannot view status or download certificate (403), matching nonexistent doc (403)
    const rt22Status = await fetch(`${h.base}/v1/documents/${docId}`, { headers: as(auditorCookieA, SYNTHETIC.tenantA) });
    expect(rt22Status.status).toBe(403);
    const rt22Content = await fetch(`${h.base}/v1/documents/${docId}/content`, { headers: as(auditorCookieA, SYNTHETIC.tenantA) });
    expect(rt22Content.status).toBe(403);
    const rt22Missing = await fetch(`${h.base}/v1/documents/${newId()}`, { headers: as(auditorCookieA, SYNTHETIC.tenantA) });
    expect(rt22Missing.status).toBe(403);

    // R2 & R3: Sibling School B admin cannot forge campus scope on School A's document; receives 404 identical to nonexistent doc
    const siblingDocStatus = await fetch(`${h.base}/v1/documents/${docId}?campusId=${schoolBInTenantA}`, {
      headers: as(adminBCookieInTenantA, SYNTHETIC.tenantA),
    });
    expect(siblingDocStatus.status).toBe(404);
    const siblingDocContent = await fetch(`${h.base}/v1/documents/${docId}/content`, {
      headers: as(adminBCookieInTenantA, SYNTHETIC.tenantA),
    });
    expect(siblingDocContent.status).toBe(404);
    const adminBMissingDoc = await fetch(`${h.base}/v1/documents/${newId()}`, {
      headers: as(adminBCookieInTenantA, SYNTHETIC.tenantA),
    });
    expect(adminBMissingDoc.status).toBe(404);
  });

  it('Probe B3: user holding both RT-02 and RT-O1 on the same school can read (200) but cannot write (403)', async () => {
    const readRes = await fetch(`${h.base}/v1/schools/${SCHOOLS.a}/settings/effective`, {
      headers: as(dualReadOnlyCookie, SYNTHETIC.tenantA),
    });
    expect(readRes.status).toBe(200);

    const form = new FormData();
    form.append('file', new Blob([new Uint8Array([1, 2, 3])], { type: 'application/pdf' }), 'blocked.pdf');
    const writeRes = await fetch(`${h.base}/v1/files`, {
      method: 'POST',
      headers: as(dualReadOnlyCookie, SYNTHETIC.tenantA),
      body: form,
    });
    expect(writeRes.status).toBe(403);
  });

  it('Probe H2: /v1/authz/explain evaluates real DB memberships (404 for non-member) and audits cross-user inspection', async () => {
    const nonMember = await fetch(`${h.base}/v1/authz/explain`, {
      method: 'POST',
      headers: as(mfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ targetUserId: 'nonexistent-user-id', resourceType: 'tenancy.student', action: 'tenancy.student.view' }),
    });
    expect(nonMember.status).toBe(404);

    const guardianExplain = await fetch(`${h.base}/v1/authz/explain`, {
      method: 'POST',
      headers: as(mfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ targetUserId: guardianUserId, resourceType: 'reports.export', action: 'reports.export.export' }),
    });
    expect(guardianExplain.status).toBe(200);
    const body = await json(guardianExplain);
    expect(body.allowed).toBe(false);
    expect(body.adminSummary.ar).toMatch(/[\u0600-\u06FF]/);
    expect(body.adminSummary.en).toMatch(/[A-Za-z]/);

    const admin = createDatabase({ url: h.urls.migrator, max: 1 });
    const auditCount = await admin.withTenant(SYNTHETIC.tenantA, async (tx) => {
      const r = await tx.execute<{ c: string }>(
        sql`select count(*)::text as c from core_audit.audit_log where action = 'authz.explain.viewed' and subject = ${guardianUserId}`,
      );
      return Number(r.rows[0]?.c ?? 0);
    });
    await admin.close();
    expect(auditCount).toBeGreaterThanOrEqual(1);
  });

  it('Probe H3: guardian cannot invoke certificate issuance (403) or file upload (403)', async () => {
    const cert = await fetch(`${h.base}/v1/documents/certificates`, {
      method: 'POST',
      headers: as(guardianCookie, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({ studentNameAr: 'طالب', studentNameEn: 'Student', gradeAr: 'الأول', locale: 'ar' }),
    });
    expect(cert.status).toBe(403);

    const form = new FormData();
    form.append('file', new Blob([new Uint8Array([1, 2, 3])], { type: 'application/pdf' }), 'blocked.pdf');
    const upload = await fetch(`${h.base}/v1/files`, {
      method: 'POST',
      headers: as(guardianCookie, SYNTHETIC.tenantA),
      body: form,
    });
    expect(upload.status).toBe(403);
  });

  it('Probe H4 & simulate: active kill switch in core_config denies route (403) and simulate flags violations', async () => {
    const admin = createDatabase({ url: h.urls.migrator, max: 1 });
    const killId = newId();
    try {
      await admin.withTenant(SYNTHETIC.tenantA, (tx) =>
        tx.execute(sql`insert into core_config.settings (tenant_id, id, layer, key, value, reason, created_by)
          values (${SYNTHETIC.tenantA}, ${killId}, 'tenant', 'ops.kill.hub', 'true'::jsonb, 'incident_test', 'test')`),
      );
      const form = new FormData();
      form.append('file', new Blob([new Uint8Array([1, 2, 3])], { type: 'application/pdf' }), 'killed.pdf');
      const killedRes = await fetch(`${h.base}/v1/files`, {
        method: 'POST',
        headers: as(mfaCookieA, SYNTHETIC.tenantA),
        body: form,
      });
      expect(killedRes.status).toBe(403);
    } finally {
      await admin.withTenant(SYNTHETIC.tenantA, (tx) =>
        tx.execute(sql`delete from core_config.settings where id = ${killId}`),
      );
      await admin.close();
    }

    const sim = await fetch(`${h.base}/v1/authz/simulate`, {
      method: 'POST',
      headers: as(mfaCookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json' }),
      body: JSON.stringify({
        baseTemplateId: 'RT-02',
        proposedRoleName: 'Cloned Admin',
        currentPermissions: ['tenancy.student.view'],
        proposedPermissions: ['tenancy.student.view', 'wellbeing.safeguarding.view'],
        scope: 'C',
        affectedUserIds: [guardianUserId],
      }),
    });
    expect(sim.status).toBe(200);
    const simBody = await json(sim);
    expect(simBody.guaranteeViolations.length).toBeGreaterThan(0);
    expect(simBody.requiresApproval).toBe(true);
  });
});
