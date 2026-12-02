import { createApiApp, createDependencies } from './app.factory.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const { app, close } = await createApiApp(createDependencies(config));
await app.listen({ host: config.host, port: config.port });

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    void close().finally(() => process.exit(0));
  });
}
