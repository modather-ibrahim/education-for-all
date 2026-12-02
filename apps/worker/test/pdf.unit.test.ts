import { afterAll, describe, expect, it } from 'vitest';
import { pdfConcurrencyFor } from '../src/config.js';
import { certificateHtml } from '../src/pdf/certificate.js';
import { PlaywrightPdfRenderer } from '../src/pdf/renderer.js';
import { embeddedFonts } from './pdf-inspect.js';

const sample = (locale: 'ar' | 'en' = 'ar') =>
  certificateHtml({ documentId: '0190f5a0-0000-7000-8000-00000000d0c1', studentNameAr: 'آمنة عبد الرحيم', studentNameEn: 'Amna Abdelrahim', gradeAr: 'السادس', locale, issuedOn: new Date('2026-12-02T00:00:00Z') });

describe('Arabic PDF rendering (Playwright, self-hosted fonts)', () => {
  const renderer = new PlaywrightPdfRenderer({ concurrency: 1, recycleEvery: 3 });
  afterAll(() => renderer.close());

  it('produces a PDF embedding IBM Plex Sans Arabic and Noto Naskh Arabic, with zero network requests', async () => {
    const pdf = await renderer.renderPdf({ html: sample('ar'), locale: 'ar' });
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-');
    const fonts = embeddedFonts(pdf);
    expect(fonts.some((f) => f.startsWith('IBMPlexSansArabic'))).toBe(true);
    expect(fonts.some((f) => f.startsWith('NotoNaskhArabic'))).toBe(true);
    // Only the two approved, self-hosted families: no system fallback font slipped in.
    expect(fonts.filter((f) => !/^(IBMPlexSansArabic|NotoNaskhArabic)-/.test(f))).toEqual([]);
    expect(renderer.blockedRequests).toEqual([]);
  });

  it('blocks and records any attempt to reach a CDN', async () => {
    const html = sample('en').replace('</body>', '<img src="https://cdn.example.com/logo.png"><link rel="stylesheet" href="https://fonts.example.com/x.css"></body>');
    await renderer.renderPdf({ html, locale: 'en' });
    expect(renderer.blockedRequests).toEqual(expect.arrayContaining(['https://cdn.example.com/logo.png', 'https://fonts.example.com/x.css']));
  });

  it('recycles the browser every N documents and never exceeds its concurrency', async () => {
    const r = new PlaywrightPdfRenderer({ concurrency: 1, recycleEvery: 3 });
    try {
      await Promise.all(Array.from({ length: 7 }, () => r.renderPdf({ html: sample(), locale: 'ar' })));
      expect(r.launches).toBe(3); // 3 + 3 + 1
      expect(r.maxObservedConcurrency).toBe(1);
    } finally {
      await r.close();
    }
  });

  it('uses concurrency 1 in lan and 2 in the cloud', () => {
    expect(pdfConcurrencyFor('lan')).toBe(1);
    expect(pdfConcurrencyFor('cell')).toBe(2);
    expect(pdfConcurrencyFor('demo')).toBe(2);
  });
});
