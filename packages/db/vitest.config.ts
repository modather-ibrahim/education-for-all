import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['@pc/source'] },
  ssr: { resolve: { conditions: ['@pc/source'] } },
  test: {
    include: ['test/**/*.test.ts'],
    testTimeout: 120_000,
    hookTimeout: 300_000,
    pool: 'forks',
    fileParallelism: false,
  },
});
