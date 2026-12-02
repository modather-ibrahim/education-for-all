import { LocalStorageAdapter } from '@pc/ports/local-storage';
import { loadWorkerConfig } from './config.js';
import { PlaywrightPdfRenderer } from './pdf/renderer.js';
import { startWorker } from './worker.js';

const config = loadWorkerConfig();
const worker = await startWorker(config, {
  storage: new LocalStorageAdapter(config.dataDir),
  renderer: new PlaywrightPdfRenderer({ concurrency: config.pdfConcurrency, recycleEvery: config.browserRecycleEvery }),
});
console.log(`worker started (profile=${config.profile}, pdfConcurrency=${config.pdfConcurrency})`);

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    void worker.stop().finally(() => process.exit(0));
  });
}
