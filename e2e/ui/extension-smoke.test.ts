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
    const cat = await server.client.addCatelog({ name: '项目文档', sort: 1 });
    await server.client.addTool({
      name: 'Van Nav Docs',
      url: 'https://docs.vannav.example.com',
      catelogId: cat.id,
      catelog: '项目文档',
      tags: ['sync'],
    });
    const tokenRes = await server.client.addApiToken('e2e-ext');
    const apiToken = tokenRes.Value || tokenRes.value;

    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium',
      deviceScaleFactor: 2,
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
      const manifest = JSON.parse(await fs.readFile(path.join(extPath, 'manifest.json'), 'utf8'));
      expect(manifest.host_permissions ?? []).toEqual([]);
      expect(manifest.permissions).not.toContain('tabs');
      await page.getByTestId('ext-input-baseurl').fill('http://nav.example.com');
      await page.getByTestId('ext-input-token').fill('example');
      await page.getByTestId('ext-save-test-btn').click();
      await expect(page.getByTestId('ext-options-notice')).toContainText('请使用 HTTPS');
      await page.getByTestId('ext-input-baseurl').fill(server.baseUrl);
      await page.getByTestId('ext-input-token').fill(apiToken);
      await page.getByTestId('ext-save-test-btn').click();

      await expect(page.getByTestId('ext-options-notice')).toContainText('连接成功');

      // A failed re-pairing must leave the working connection intact.
      await page.getByTestId('ext-input-token').fill('invalid-test-token');
      await page.getByTestId('ext-save-test-btn').click();
      await expect(page.getByTestId('ext-options-notice')).toContainText('未保存');

      // Open Popup & trigger two-way sync
      const popup = await context.newPage();
      await popup.goto(`chrome-extension://${extId}/popup.html`);
      await popup.setViewportSize({ width: 380, height: 460 });
      await expect(popup.getByTestId("ext-open-admin")).toBeVisible();
      await popup.getByLabel('标题').fill('Van Nav · 开源导航站');
      await popup.getByLabel('网址').fill('https://github.com/Mereithhh/van-nav');
      await popup.getByLabel(/标签/).fill('导航 开源 书签');
      const capture = async (file: string) => {
        if (process.env.VAN_NAV_CAPTURE_DIR) {
          await popup.locator('#root').screenshot({
            path: path.join(process.env.VAN_NAV_CAPTURE_DIR, file), animations: 'disabled',
          });
        }
      };
      await capture('popup.png');
      await popup.getByTestId('ext-save-submit').click();
      await expect(popup.getByTestId('ext-save-submit')).toBeDisabled();
      await expect(popup.getByText(/已保存到/)).toBeVisible();
      await popup.getByTestId('ext-tab-search').click();
      const search = popup.getByLabel('搜索书签');
      await search.fill('Van Nav');
      await expect(popup.locator('#result-1')).toBeVisible();
      await search.press('ArrowDown');
      await expect(popup.locator('#result-1')).toHaveAttribute('aria-current', 'true');
      await capture('search.png');
      await popup.getByTestId('ext-tab-sync').click();
      await popup.getByRole('button', { name: '预览变更' }).click();
      await expect(popup.getByText(/差异预览/)).toBeVisible();
      await expect(popup.getByText('双向同步 · 最新修改优先')).toBeVisible();
      const roots = () => popup.evaluate(async () => {
        const { chrome } = globalThis as unknown as {
          chrome: { bookmarks: { getChildren: (id: string) => Promise<{ title: string }[]> } };
        };
        return (await chrome.bookmarks.getChildren('1')).map((node) => node.title);
      });
      expect(await roots()).not.toContain('VanNav');
      await capture('sync.png');
      await popup.getByTestId('ext-sync-now-btn').click();
      await expect(popup.getByText(/同步完成/)).toBeVisible();
      expect(await roots()).toContain('VanNav');

      const before = await server.client.getAdminAll();
      await page.getByTestId('ext-input-token').fill(apiToken);
      await page.getByLabel('浏览器书签同步目录名').fill('NewRoot');
      await page.getByTestId('ext-save-test-btn').click();
      await expect(page.getByTestId('ext-options-notice')).toContainText('连接成功');
      await popup.reload();
      await popup.getByTestId('ext-tab-sync').click();
      await popup.getByRole('button', { name: '预览变更' }).click();
      await expect(popup.getByText('本地 0 项 · 远程 0 项')).toBeVisible();
      expect(await roots()).not.toContain('NewRoot');
      await popup.getByTestId('ext-sync-now-btn').click();
      await expect(popup.getByText(/同步完成/)).toBeVisible();
      expect(await roots()).toContain('NewRoot');
      // Icon discovery runs asynchronously, independently of bookmark sync.
      const after = await server.client.getAdminAll();
      expect(after.tools.map(({ logo, ...tool }) => tool)).toEqual(before.tools.map(({ logo, ...tool }) => tool));
      expect(after.catelogs).toEqual(before.catelogs);
      // A remote deletion must be confirmed, and cancelling leaves both roots intact.
      const doc = after.tools.find((tool) => tool.name === 'Van Nav Docs')!;
      await server.client.deleteTool(doc.id);
      const countDocs = () => popup.evaluate(async () => {
        const { chrome } = globalThis as unknown as {
          chrome: { bookmarks: { search: (q: { title: string }) => Promise<unknown[]> } };
        };
        return (await chrome.bookmarks.search({ title: 'Van Nav Docs' })).length;
      });
      expect(await countDocs()).toBe(2);
      const sync = popup.getByTestId('ext-sync-now-btn');
      popup.once('dialog', (dialog) => dialog.dismiss());
      await sync.click();
      await expect(sync).toBeEnabled();
      expect(await countDocs()).toBe(2);
      popup.once('dialog', (dialog) => dialog.accept());
      await sync.click();
      await expect(popup.getByText(/同步完成/)).toBeVisible();
      expect(await countDocs()).toBe(1);
    } finally {
      await context.close();
    }
  } finally {
    await server.stop();
    await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
});
