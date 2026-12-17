import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import { startIsolatedVanNav } from '../lib/server.ts';

test('[P0] Chrome pairs via settings and popup, then syncs bookmarks both ways', async () => {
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

      // #127: opening options.html directly bypasses Chrome's native options routing.
      const manifest = JSON.parse(await fs.readFile(path.join(extPath, 'manifest.json'), 'utf8'));
      expect(manifest.host_permissions ?? []).toEqual([]);
      expect(manifest.permissions).not.toContain('tabs');
      expect(manifest.options_ui).toEqual({ page: 'options.html', open_in_tab: true });
      const popupUrl = `chrome-extension://${extId}/popup.html`;
      const optionsUrl = `chrome-extension://${extId}/options.html`;
      const firstRun = await context.newPage();
      await firstRun.setViewportSize({ width: 380, height: 500 });
      await firstRun.goto(popupUrl);
      const json = JSON.stringify({ baseUrl: server.baseUrl + '/', token: apiToken }, null, 2);
      const paste = firstRun.getByLabel('扩展配对 JSON');
      await expect(paste).toHaveAttribute('type', 'password');
      await expect(firstRun.getByRole('button', { name: '配对并测试连接' })).toBeDisabled();
      await paste.fill('not-json-secret');
      await paste.press('Enter');
      await expect(firstRun.getByRole('alert')).toContainText('格式有误');
      await expect(firstRun.getByRole('alert')).not.toContainText('not-json-secret');
      await paste.fill(JSON.stringify({ baseUrl: server.baseUrl, token: 'invalid' }));
      await firstRun.getByRole('button', { name: '配对并测试连接' }).click();
      await expect(firstRun.getByRole('alert')).toContainText('认证失败');
      await firstRun.reload();
      await expect(paste).toHaveValue('');

      const [page] = await Promise.all([
        context.waitForEvent('page'),
        firstRun.getByRole('button', { name: '打开配对设置' }).click(),
      ]);
      await expect(page).toHaveURL(optionsUrl);
      const input = page.getByLabel('扩展配对 JSON');
      const parse = page.getByRole('button', { name: '解析填入' });
      for (const invalid of ['null', '{}', '{"baseUrl":123,"token":{}}', '{"baseUrl":" ","token":"x"}']) {
        await input.fill(invalid);
        await expect(page.getByTestId('ext-save-test-btn')).toBeDisabled();
        await parse.click();
        await expect(page.getByTestId('ext-options-notice')).toContainText('非空');
      }
      await input.fill('');
      await page.getByTestId('ext-input-baseurl').fill('http://nav.example.com');
      await page.getByTestId('ext-input-token').fill('example');
      await page.getByTestId('ext-save-test-btn').click();
      await expect(page.getByTestId('ext-options-notice')).toContainText('请使用 HTTPS');
      await input.fill(json);
      await parse.click();
      await expect(input).toHaveValue('');
      await expect(page.getByTestId('ext-input-baseurl')).toHaveValue(server.baseUrl);
      await expect(page.getByTestId('ext-input-token')).toHaveValue(apiToken);
      await page.getByTestId('ext-save-test-btn').click();
      await expect(page.getByTestId('ext-options-notice')).toContainText('连接成功');
      await page.getByTestId('ext-input-baseurl').fill('https://other.example.com');
      await expect(page.getByTestId('ext-input-token')).toHaveValue('');
      await page.close();

      // Check the alternative first-run flow from a clean extension configuration.
      await firstRun.evaluate(async () => {
        const { chrome } = globalThis as unknown as {
          chrome: { storage: { local: { remove(key: string): Promise<void> } } };
        };
        await chrome.storage.local.remove('vn_ext_config');
      });
      await firstRun.reload();
      const [settings] = await Promise.all([
        context.waitForEvent('page'),
        firstRun.getByTestId('ext-open-options').click(),
      ]);
      await expect(settings).toHaveURL(optionsUrl);
      await expect(settings.getByTestId('ext-input-baseurl')).toHaveValue('');
      await firstRun.bringToFront();
      await paste.fill(json);
      await expect(firstRun.getByText('将连接到 ' + server.baseUrl)).toBeVisible();
      await firstRun.getByRole('button', { name: '配对并测试连接' }).click();
      await expect(firstRun.getByRole('status')).toContainText('配对成功');
      await expect(firstRun.getByTestId('ext-open-admin')).toBeVisible();
      // A reused options tab must show the new connection, not the old blank form.
      await expect(settings.getByTestId('ext-input-baseurl')).toHaveValue(server.baseUrl);
      await expect(settings.getByTestId('ext-input-token')).toHaveValue(apiToken);
      await firstRun.getByTestId('ext-tab-sync').click();
      await expect(firstRun.getByText('已关闭', { exact: true })).toBeVisible();
      await firstRun.getByRole('button', { name: '调整' }).click();
      await expect.poll(() => settings.evaluate(() => document.hasFocus())).toBe(true);
      expect(context.pages().filter(p => p.url() === optionsUrl)).toHaveLength(1);
      await firstRun.close();

      // A failed re-pairing must leave the working connection intact.
      await settings.getByTestId('ext-input-token').fill('invalid-test-token');
      await settings.getByTestId('ext-save-test-btn').click();
      await expect(settings.getByTestId('ext-options-notice')).toContainText('未保存');

      // Open Popup & trigger two-way sync
      const popup = await context.newPage();
      await popup.goto(popupUrl);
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
      await settings.getByTestId('ext-input-token').fill(apiToken);
      await settings.getByLabel('浏览器书签同步目录名').fill('NewRoot');
      await settings.getByTestId('ext-save-test-btn').click();
      await expect(settings.getByTestId('ext-options-notice')).toContainText('连接成功');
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
