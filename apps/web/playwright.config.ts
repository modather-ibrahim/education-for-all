import { defineConfig, devices } from '@playwright/test';

// MS-02 S0 design-system e2e (contract §D). Chromium only, one worker (lan-safe concurrency),
// dev server on a fixed port; no external network is used or allowed by the specs.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? 'line' : 'list',
  use: {
    baseURL: 'http://localhost:5199',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'pnpm exec vite --port 5199 --strictPort',
    url: 'http://localhost:5199/design-system',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
