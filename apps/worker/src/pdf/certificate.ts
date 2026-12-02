import { DIRECTION, t, type Locale } from '@pc/i18n';
import { embeddedFontCss } from './fonts.js';

export interface CertificateData {
  readonly documentId: string;
  readonly studentNameAr: string;
  readonly studentNameEn: string;
  readonly gradeAr: string;
  readonly locale: Locale;
  readonly issuedOn: Date;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Synthetic certificate: RTL layout with logical properties only, Naskh for names, Plex for UI text. */
export function certificateHtml(d: CertificateData): string {
  const dir = DIRECTION[d.locale];
  const date = new Intl.DateTimeFormat(d.locale === 'ar' ? 'ar-AE-u-nu-arab' : 'en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(d.issuedOn);
  return `<!doctype html>
<html lang="${d.locale}" dir="${dir}">
<head>
<meta charset="utf-8">
<style>
${embeddedFontCss()}
html,body{margin:0}
body{font-family:'IBM Plex Sans Arabic',sans-serif;color:#1b2a3a}
.frame{border:3px double #1f5e7a;padding-block:48px;padding-inline:40px;text-align:center;min-block-size:220mm;box-sizing:border-box}
h1{font-weight:700;font-size:34px;margin-block:0 32px}
.awarded{font-size:18px;margin-block-end:12px}
.name{font-family:'Noto Naskh Arabic',serif;font-size:40px;font-weight:700;margin-block:8px}
.name-en{font-size:18px;margin-block-end:24px}
.grade{font-size:20px}
.meta{margin-block-start:48px;font-size:14px}
.synthetic{margin-block-start:24px;font-size:12px;color:#8a3b12}
</style>
</head>
<body>
<div class="frame">
  <h1>${esc(t(d.locale, 'certificate.title'))}</h1>
  <div class="awarded">${esc(t(d.locale, 'certificate.awarded_to'))}</div>
  <div class="name">${esc(d.studentNameAr)}</div>
  <div class="name-en" dir="ltr">${esc(d.studentNameEn)}</div>
  <div class="grade">${esc(t(d.locale, 'certificate.grade'))}: ${esc(d.gradeAr)}</div>
  <div class="meta">${esc(t(d.locale, 'certificate.issued_on'))} ${esc(date)} · <span dir="ltr">${esc(d.documentId)}</span></div>
  <div class="synthetic">${esc(t(d.locale, 'certificate.synthetic'))}</div>
</div>
</body>
</html>`;
}
