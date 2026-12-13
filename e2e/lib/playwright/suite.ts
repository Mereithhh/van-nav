import { test as base, expect } from '@playwright/test';
import { startIsolatedVanNav, type RunningVanNav } from '../server.ts';

export const test = base.extend<{}, { server: RunningVanNav }>({
  server: [
    async ({}, use) => {
      const instance = await startIsolatedVanNav();
      await use(instance);
      await instance.stop();
    },
    { scope: 'worker' },
  ],
  baseURL: async ({ server }, use) => {
    await use(server.baseUrl);
  },
});

export { expect };
