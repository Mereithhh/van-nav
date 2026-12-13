import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './ui',
  testMatch: 'visual-*.test.ts',
  outputDir: './reports/visual-results',
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    screenshot: 'only-on-failure',
  },
});
