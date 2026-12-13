import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import { startIsolatedVanNav } from '../lib/server.ts';

test('[P1] unpacked Chrome MV3 extension pairs with Van Nav and executes two-way bookmark sync', async () => {
  const extPath = path.resolve(import.meta.dirname, '../../apps/extension/.output/chrome-mv3');
  const server = await startIsolatedVanNav();
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'van-nav-ext-profile-'));

  try {
    // Seed server data & create an API Token
    const cat = await server.client.addCatelog({ name: '扩展同步测试', sort: 1 });
    await server.client.addTool({
      name: 'Van Nav Docs',
      url: 'https://docs.vannav.example.com',
      catelogId: cat.id,
      catelog: '扩展同步测试',
      tags: ['sync'],
    });
    const tokenRes = await server.client.addApiToken('e2e-ext');
    const apiToken = tokenRes.Value || tokenRes.value;

    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium',
      headless: true,
      args: [
        `--disable-extensions-except=${extPath}`,
        `--load-extension=${extPath}`,
      ],
    });

    try {
      let [serviceWorker] = context.serviceWorkers();
      if (!serviceWorker) {
        serviceWorker = await context.waitForEvent('serviceworker', { timeout: 15_000 });
      }
      const extId = serviceWorker.url().split('/')[2];
      expect(extId).toBeTruthy();

      // Open extension Options page, pair with isolated server, test connection, and run sync
      const page = await context.newPage();
      await page.goto(`chrome-extension://${extId}/options.html`);
      await page.getByTestId('ext-input-baseurl').fill(server.baseUrl);
      await page.getByTestId('ext-input-token').fill(apiToken);
      await page.getByTestId('ext-save-test-btn').click();

      await expect(page.getByTestId('ext-options-notice')).toContainText('连接成功');

      // Open Popup & trigger two-way sync
      const popup = await context.newPage();
      await popup.goto(`chrome-extension://${extId}/popup.html`);
      await popup.getByTestId('ext-tab-sync').click();
      await popup.getByTestId('ext-sync-now-btn').click();
      await expect(popup.getByText(/同步完成/)).toBeVisible();
    } finally {
      await context.close();
    }
  } finally {
    await server.stop();
    await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
});
