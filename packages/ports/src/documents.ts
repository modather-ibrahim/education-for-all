export interface PdfRenderRequest {
  readonly html: string;
  readonly locale: 'ar' | 'en';
}

/** Document rendering port (headless browser in a worker; NFR-LOC-06). */
export interface DocumentRendererPort {
  renderPdf(request: PdfRenderRequest): Promise<Uint8Array>;
  close(): Promise<void>;
}
