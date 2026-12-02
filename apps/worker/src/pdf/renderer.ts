import { chromium, type Browser } from 'playwright';
import type { DocumentRendererPort, PdfRenderRequest } from '@pc/ports';

export interface RendererOptions {
  /** Relaunch the browser after this many documents (default 25). */
  readonly recycleEvery?: number;
  /** Max documents rendered at once by this renderer (1 in `lan`, 2 in the cloud). */
  readonly concurrency: number;
}

/**
 * Headless Chromium PDF renderer (NFR-LOC-06: HarfBuzz shaping for Arabic).
 * - Every network request is aborted and recorded: fonts and assets are inlined, nothing reaches a CDN.
 * - The browser is recycled every N documents; concurrency is bounded by a local semaphore.
 */
export class PlaywrightPdfRenderer implements DocumentRendererPort {
  #browser: Browser | null = null;
  #rendered = 0;
  #active = 0;
  #waiters: Array<() => void> = [];
  readonly blockedRequests: string[] = [];
  launches = 0;
  maxObservedConcurrency = 0;

  constructor(private readonly options: RendererOptions) {}

  private async acquire(): Promise<void> {
    if (this.#active < this.options.concurrency) {
      this.#active += 1;
      return;
    }
    await new Promise<void>((resolve) => this.#waiters.push(resolve));
    this.#active += 1;
  }

  private release(): void {
    this.#active -= 1;
    this.#waiters.shift()?.();
  }

  private async browser(): Promise<Browser> {
    const recycleEvery = this.options.recycleEvery ?? 25;
    if (this.#browser && this.#rendered >= recycleEvery && this.#active === 1) {
      const old = this.#browser;
      this.#browser = null;
      this.#rendered = 0;
      await old.close();
    }
    if (!this.#browser) {
      this.#browser = await chromium.launch({ headless: true, args: ['--disable-dev-shm-usage', '--no-first-run'] });
      this.launches += 1;
    }
    return this.#browser;
  }

  async renderPdf(request: PdfRenderRequest): Promise<Uint8Array> {
    await this.acquire();
    this.maxObservedConcurrency = Math.max(this.maxObservedConcurrency, this.#active);
    try {
      const browser = await this.browser();
      const context = await browser.newContext({ locale: request.locale === 'ar' ? 'ar' : 'en', javaScriptEnabled: false, offline: true });
      try {
        await context.route('**/*', (route) => {
          const url = route.request().url();
          if (url.startsWith('data:') || url === 'about:blank') return route.continue();
          this.blockedRequests.push(url);
          return route.abort('blockedbyclient');
        });
        const page = await context.newPage();
        await page.setContent(request.html, { waitUntil: 'load' });
        await page.evaluate('document.fonts.ready.then(() => true)').catch(() => undefined);
        const pdf = await page.pdf({ format: 'A4', printBackground: true, margin: { top: '18mm', bottom: '18mm', left: '16mm', right: '16mm' } });
        this.#rendered += 1;
        return new Uint8Array(pdf);
      } finally {
        await context.close();
      }
    } finally {
      this.release();
    }
  }

  async close(): Promise<void> {
    await this.#browser?.close();
    this.#browser = null;
  }
}
