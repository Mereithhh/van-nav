import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './ui',
  testMatch: 'extension-*.test.ts',
  outputDir: './reports/extension-results',
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
});
