import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './ui',
  testIgnore: ['visual-*.test.ts', 'extension-*.test.ts'],
  outputDir: './reports/test-results',
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  reporter: [['list'], ['html', { open: 'never', outputFolder: './reports/playwright-html' }]],
  use: {
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
