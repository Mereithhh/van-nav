import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import { startIsolatedVanNav } from '../lib/server.ts';

test('[P0] standalone new tab connects to a site and filters nested bookmarks', async () => {
  const ext = path.resolve(import.meta.dirname, '../../apps/extension/.output/newtab-chrome-mv3');
  const manifest = JSON.parse(await fs.readFile(path.join(ext, 'manifest.json'), 'utf8'));
  expect(manifest.permissions).toEqual(['storage']);
  expect(manifest.chrome_url_overrides).toEqual({newtab: 'newtab.html'});
  const server = await startIsolatedVanNav({adminPath: '/manage-home'});
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vn-tab-'));
  try {
    const cat = await server.client.addCatelog({name:'开发工具'});
    const child = await server.client.addCatelog({name:'嵌套', parentId:cat.id});
    await server.client.addTool({name:'我的文档',url:'https://example.org/docs',catelogId:child.id,catelog:'嵌套',tags:['guide']});
    await server.client.addTool({name:'其他工具',url:'https://example.org/other',catelog:'其他'});
    await server.client.addTool({name:'隐藏工具',url:'https://example.org/secret',catelog:'其他',hide:true});
    const context = await chromium.launchPersistentContext(dir, {
      channel:'chromium', headless:true,
      args:[`--disable-extensions-except=${ext}`,`--load-extension=${ext}`],
    });
    try {
      const page = await context.newPage();
      await page.goto('chrome://newtab/');
      await page.getByLabel('站点地址').fill('http://untrusted.example.org');
      await page.getByText('连接并保存').click();
      await expect(page.getByRole('alert')).toContainText('HTTPS');
      await page.getByLabel('站点地址').fill(server.baseUrl);
      await page.getByText('连接并保存').click();
      const tools = page.locator('main a[href^="https://example.org/"]');
      await expect(tools).toHaveCount(2);
      await expect(page.getByRole('link',{name:'后台'})).toHaveAttribute('href', server.baseUrl+'/login');
      await page.getByRole('button',{name:/开发工具/}).click();
      await expect(tools).toHaveCount(1);
      await expect(tools).toContainText('我的文档');
      await page.reload();
      await expect(tools).toHaveCount(2);
      const input = page.getByLabel('搜索站内书签');
      await input.fill('guide');
      await expect(tools).toHaveCount(1);
      await input.press('Escape');
      await page.getByLabel('新标签页设置').click();
      const apiToken = await server.client.addApiToken('newtab');
      await page.locator('input[type=password]').fill(apiToken.Value || apiToken.value || '');
      await page.getByText('连接并保存').click();
      await expect(tools).toHaveCount(3);
      await expect(page.getByRole('link',{name:'后台'})).toHaveAttribute('href', server.baseUrl+'/manage-home/tools');
      await page.getByLabel('新标签页设置').click();
      await page.getByLabel('站点地址').fill('https://changed.example.org');
      await expect(page.locator('input[type=password]')).toHaveValue('');
      await page.getByText('取消').click();
      await expect(tools).toHaveCount(3);
    } finally { await context.close(); }
  } finally {
    await server.stop();
    await fs.rm(dir,{recursive:true,force:true});
  }
});
