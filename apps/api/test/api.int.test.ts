import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Validator } from '@seriousme/openapi-schema-validator';
import { createDatabase, sql } from '@pc/db';
import { newId } from '@pc/ports';
import { SYNTHETIC } from '@pc/testkit';
import { buildOpenApi } from '../src/openapi.js';
import { SCHOOLS, signIn, startApi, USERS, type ApiHarness } from './harness.js';

let h: ApiHarness;
let cookieA: string;
let cookieB: string;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- assertions inspect untyped JSON
const json = (r: Response): Promise<any> => r.json();
const as = (cookie: string, tenant: string, extra: Record<string, string> = {}) => ({ cookie, 'x-tenant-id': tenant, ...extra });

beforeAll(async () => {
  h = await startApi();
  cookieA = await signIn(h.base, USERS.a);
  cookieB = await signIn(h.base, USERS.b);
});
afterAll(async () => {
  await h?.stop();
});

describe('identity and tenant resolution', () => {
  it('health is green on PostgreSQL alone', async () => {
    const res = await fetch(`${h.base}/v1/health`);
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ status: 'ok', database: 'ok' });
  });

  it('answers unauthenticated calls with a bilingual problem document (Arabic by default)', async () => {
    const ar = await fetch(`${h.base}/v1/me`);
    expect(ar.status).toBe(401);
    expect(ar.headers.get('content-type')).toContain('application/problem+json');
    expect(await json(ar)).toMatchObject({ code: 'auth.unauthenticated', title: 'سجّل دخولك أولاً.' });
    const en = await fetch(`${h.base}/v1/me`, { headers: { 'accept-language': 'en' } });
    expect((await json(en)).title).toBe('Please sign in first.');
  });

  it('signs in through the Auth port and resolves membership under RLS', async () => {
    const res = await fetch(`${h.base}/v1/me`, { headers: as(cookieA, SYNTHETIC.tenantA) });
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ email: USERS.a.email, tenantId: SYNTHETIC.tenantA, roles: ['school_admin'] });
  });

  it('a valid session for tenant A gets 404 (not 403) when it routes to tenant B', async () => {
    const res = await fetch(`${h.base}/v1/me`, { headers: as(cookieA, SYNTHETIC.tenantB) });
    expect(res.status).toBe(404);
    expect((await json(res)).code).toBe('auth.not_a_member');
  });

  it('serves the self-hosted web client with an SPA fallback, never for API paths', async () => {
    for (const path of ['/', '/settings/schools']) {
      const res = await fetch(`${h.base}${path}`);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain('id="root"');
    }
    const api = await fetch(`${h.base}/v1/does-not-exist`);
    expect(api.status).toBe(404);
    expect(api.headers.get('content-type')).toContain('application/problem+json');
  });

  it('public self sign-up is closed', async () => {
    const res = await fetch(`${h.base}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
      body: JSON.stringify({ email: 'x@synthetic.test', password: 'synthetic-password-x', name: 'x' }),
    });
    expect(res.status).toBe(404);
  });
});

describe('commands: Zod validation and idempotency', () => {
  const post = (body: unknown, key?: string) =>
    fetch(`${h.base}/v1/schools`, {
      method: 'POST',
      headers: as(cookieA, SYNTHETIC.tenantA, { 'content-type': 'application/json', ...(key ? { 'idempotency-key': key } : {}) }),
      body: JSON.stringify(body),
    });
  const school = { nameAr: 'مدرسة الأمل', nameEn: 'Al Amal School', curriculumProfile: 'SD' };

  it('rejects an invalid body with 422 from the Zod contract (no class-validator)', async () => {
    const res = await post({ nameAr: 'x', curriculumProfile: 'SD' }, newId());
    expect(res.status).toBe(422);
    const body = await json(res);
    expect(body.code).toBe('request.invalid');
    expect(body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['nameAr', 'nameEn']));
  });

  it('requires an Idempotency-Key', async () => {
    expect((await post(school)).status).toBe(400);
  });

  it('the same Idempotency-Key twice creates one school; a different payload is refused', async () => {
    const key = newId();
    const first = await post(school, key);
    expect(first.status).toBe(201);
    const a = await json(first);
    const second = await json(await post(school, key));
    expect(second).toEqual({ ...a, replayed: true });
    expect(a.replayed).toBe(false);
    const conflict = await post({ ...school, nameEn: 'Other' }, key);
    expect(conflict.status).toBe(409);
    expect((await json(conflict)).code).toBe('operation.payload_mismatch');
  });

  it('refuses a curriculum the tenant’s country does not permit', async () => {
    const res = await post({ ...school, curriculumProfile: 'KSA-NATIONAL' }, newId());
    expect(res.status).toBe(422);
    expect((await json(res)).code).toBe('curriculum.not_permitted');
  });
});

describe('integration: a Sudanese-curriculum school inside a UAE cell (DEC-056, T139 §6.1)', () => {
  it('excludes what the curriculum requests but the country forbids, end to end through the database', async () => {
    // The tenant (contract) further restricts payment rails; stored in core_config under RLS.
    const admin = createDatabase({ url: h.urls.migrator, max: 1 });
    await admin.withTenant(SYNTHETIC.tenantA, (tx) =>
      tx.execute(sql`insert into core_config.settings (tenant_id, id, layer, key, value, reason, created_by)
        values (${SYNTHETIC.tenantA}, ${newId()}, 'tenant', 'payments.rails', '["card","pdc","bank_transfer_proof"]'::jsonb, 'contract', 'test')`),
    );
    await admin.close();

    const keys = 'academic.ranking,finance.multi_currency,finance.bank_transfer_proof,payments.rails,market.code';
    const res = await fetch(`${h.base}/v1/schools/${SCHOOLS.a}/settings/effective?keys=${keys}`, { headers: as(cookieA, SYNTHETIC.tenantA) });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body).toMatchObject({ country: 'UAE', curriculum: 'SD' });
    const get = (k: string) => body.settings.find((s: { key: string }) => s.key === k);
    expect(get('academic.ranking').value).toBe(true); // curriculum axis applies
    expect(get('market.code').value).toBe('UAE');
    expect(get('finance.multi_currency').value).toBe(false); // country axis wins
    expect(get('finance.bank_transfer_proof').value).toBe(false);
    expect(get('payments.rails').value).toEqual(['card', 'pdc']);
    const excluded = get('payments.rails').trace.flatMap((s: { excluded?: string[] }) => s.excluded ?? []);
    expect(excluded).toEqual(['bank_transfer_proof', 'bank_transfer_proof']); // from the curriculum, then from the tenant
    expect(get('finance.multi_currency').trace.find((s: { layer: string }) => s.layer === 'curriculum')).toMatchObject({ outcome: 'rejected' });
  });

  it('tenant B cannot read tenant A’s school settings', async () => {
    const res = await fetch(`${h.base}/v1/schools/${SCHOOLS.a}/settings/effective`, { headers: as(cookieB, SYNTHETIC.tenantB) });
    expect(res.status).toBe(404);
  });
});

describe('real multipart upload (@fastify/multipart)', () => {
  const upload = (bytes: Uint8Array | null, cookie = cookieA, tenant: string = SYNTHETIC.tenantA) => {
    const form = new FormData();
    if (bytes) form.append('file', new Blob([bytes], { type: 'application/pdf' }), 'شهادة-اختبار.pdf');
    else form.append('note', 'no file');
    return fetch(`${h.base}/v1/files`, { method: 'POST', headers: as(cookie, tenant), body: form });
  };

  it('streams a real file to tenant storage and returns its size and SHA-256', async () => {
    const bytes = randomBytes(150 * 1024);
    const res = await upload(bytes);
    expect(res.status).toBe(201);
    const body = await json(res);
    expect(body).toMatchObject({ filename: 'شهادة-اختبار.pdf', contentType: 'application/pdf', size: bytes.length });
    expect(body.sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
    const onDisk = await readFile(join(h.config.dataDir, SYNTHETIC.tenantA, 'uploads', body.id));
    expect(Buffer.compare(onDisk, bytes)).toBe(0);
  });

  it('refuses a file above the limit with 413 and a missing file with 422', async () => {
    expect((await upload(randomBytes(300 * 1024))).status).toBe(413);
    expect((await upload(null)).status).toBe(422);
  });
});

describe('OpenAPI 3.1 generated from the Zod contracts', () => {
  it('is a valid OpenAPI 3.1 document describing the multipart upload and the problem-free contracts', async () => {
    const doc = buildOpenApi(h.api.app, 'test');
    expect(doc.openapi).toBe('3.1.0');
    const result = await new Validator().validate(doc as never);
    expect(result.errors ?? []).toEqual([]);
    expect(result.valid).toBe(true);
    const upload = doc.paths['/v1/files']?.post?.requestBody as { content: Record<string, { schema: { properties: Record<string, unknown> } }> };
    expect(upload.content['multipart/form-data']?.schema.properties['file']).toEqual({ type: 'string', contentMediaType: 'application/octet-stream' });
    const create = doc.paths['/v1/schools']?.post?.requestBody as { content: Record<string, { schema: { $ref: string } }> };
    expect(create.content['application/json']?.schema.$ref).toBe('#/components/schemas/CreateSchool');
  });
});
