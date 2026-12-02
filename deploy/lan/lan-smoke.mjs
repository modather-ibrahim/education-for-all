#!/usr/bin/env node
// lan smoke test, run INSIDE the internal (egress-denied) network (MS-00 sprint 1 §5):
// no internet, HTTPS via the name-constrained local CA, sign-in, Arabic certificate PDF with embedded fonts,
// and a web client that references no CDN.
import { readFileSync } from 'node:fs';

const base = process.env.PC_BASE_URL;
const report = [];
const pass = (name, detail = '') => report.push({ check: name, ok: true, detail });
const fail = (name, detail) => {
  report.push({ check: name, ok: false, detail });
  throw new Error(`${name}: ${detail}`);
};

async function main() {
  // 1. Egress is denied: the internet is unreachable from inside the school network.
  for (const target of ['https://example.com', 'https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic', 'http://1.1.1.1']) {
    const reached = await fetch(target, { signal: AbortSignal.timeout(5000) }).then(() => true, () => false);
    if (reached) fail('egress denied', `${target} was reachable`);
  }
  pass('egress denied', 'example.com, a font CDN and 1.1.1.1 are unreachable');

  // 2. HTTPS on school.local, trusted only through the local root (NODE_EXTRA_CA_CERTS), constraint self-check.
  const health = await fetch(`${base}/v1/health`);
  const h = await health.json();
  if (!health.ok || h.profile !== 'lan' || h.database !== 'ok') fail('health', JSON.stringify(h));
  pass('https + health', `profile=${h.profile}; ${readFileSync('/pki/constraint-check.txt', 'utf8').trim()}; root SHA-256 ${readFileSync('/pki/root.fingerprint', 'utf8').trim().slice(0, 23)}…`);

  // 3. Sign in with the embedded identity provider (Auth port), then /v1/me resolves the single lan tenant.
  const signIn = await fetch(`${base}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ email: process.env.PC_SEED_EMAIL, password: process.env.PC_SEED_PASSWORD }),
  });
  if (signIn.status !== 200) fail('sign-in', `${signIn.status} ${await signIn.text()}`);
  const cookie = signIn.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const me = await (await fetch(`${base}/v1/me`, { headers: { cookie } })).json();
  if (me.tenantId !== process.env.PC_LAN_TENANT_ID) fail('sign-in', JSON.stringify(me));
  pass('sign-in', `${me.email} → tenant ${me.tenantId} (${me.roles.join(',')})`);

  // 4. Arabic certificate: API → outbox → relay → pg-boss → Playwright worker → tenant storage.
  const queued = await fetch(`${base}/v1/documents/certificates`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ studentNameAr: 'فاطمة الزهراء عثمان', studentNameEn: 'Fatima Alzahraa Osman', gradeAr: 'السادس', locale: 'ar' }),
  });
  if (queued.status !== 202) fail('certificate', `${queued.status} ${await queued.text()}`);
  const { id } = await queued.json();
  const deadline = Date.now() + 120_000;
  let status;
  do {
    await new Promise((r) => setTimeout(r, 1000));
    status = await (await fetch(`${base}/v1/documents/${id}`, { headers: { cookie } })).json();
  } while (status.status !== 'ready' && Date.now() < deadline);
  if (status.status !== 'ready') fail('certificate', 'not rendered within 120 s');
  const pdf = Buffer.from(await (await fetch(`${base}/v1/documents/${id}/content`, { headers: { cookie } })).arrayBuffer());
  const fonts = [...new Set([...pdf.toString('latin1').matchAll(/\/FontName\s*\/[A-Z]{6}\+([A-Za-z0-9-]+)/g)].map((m) => m[1]))];
  if (pdf.subarray(0, 5).toString() !== '%PDF-') fail('certificate', 'not a PDF');
  if (!fonts.some((f) => f.startsWith('NotoNaskhArabic')) || !fonts.some((f) => f.startsWith('IBMPlexSansArabic'))) fail('certificate', `fonts: ${fonts.join(',')}`);
  if (fonts.some((f) => !/^(IBMPlexSansArabic|NotoNaskhArabic)-/.test(f))) fail('certificate', `system fallback font embedded: ${fonts.join(',')}`);
  pass('arabic certificate pdf', `${pdf.length} bytes; embedded fonts: ${fonts.join(', ')}`);

  // 5. The web client is served by the box and references no CDN.
  const html = await (await fetch(`${base}/`)).text();
  const assets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  const external = assets.filter((a) => /^https?:\/\//.test(a));
  for (const a of assets.filter((x) => x.endsWith('.css'))) {
    const css = await (await fetch(new URL(a, base))).text();
    external.push(...[...css.matchAll(/url\((https?:[^)]+)\)/g)].map((m) => m[1]));
  }
  if (!html.includes('id="root"') || external.length) fail('web assets', `external: ${external.join(', ') || 'none'}; html ok=${html.includes('id="root"')}`);
  pass('web client self-hosted', `${assets.length} local assets, 0 external URLs`);
}

main()
  .then(() => {
    console.log(JSON.stringify({ result: 'PASS', report }, null, 2));
  })
  .catch((error) => {
    console.error(JSON.stringify({ result: 'FAIL', error: error.message, report }, null, 2));
    process.exit(1);
  });
