import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['@pc/source'] },
  ssr: { resolve: { conditions: ['@pc/source'] } },
  test: { include: ['test/**/*.test.ts'] },
});
