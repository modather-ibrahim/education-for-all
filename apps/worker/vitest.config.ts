import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['@pc/source'] },
  ssr: { resolve: { conditions: ['@pc/source'] } },
  // NestJS DI needs legacy decorators + design:paramtypes metadata.
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  test: {
    projects: [
      { extends: true, test: { name: 'unit', include: ['test/**/*.unit.test.ts'], testTimeout: 60_000 } },
      { extends: true, test: { name: 'integration', include: ['test/**/*.int.test.ts'], testTimeout: 180_000, hookTimeout: 300_000, fileParallelism: false } },
    ],
  },
});
