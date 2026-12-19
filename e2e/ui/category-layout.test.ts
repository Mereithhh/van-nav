import { expect, test } from '../lib/playwright/suite.ts';

// Headless Chromium otherwise hides the scrollbar and its layout shift.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

test('[P1] filtering to a subcategory keeps the toolbar in place (#135)', async ({ page, server }) => {
  const parent = await server.client.addCatelog({ name: '工具集合' });
  const child = await server.client.addCatelog({ name: '精选工具', parentId: parent.id });
  for (let i = 0; i < 24; i++) {
    await server.client.addTool({
      name: `工具 ${i}`, url: `https://example.org/${i}`, logo: '/logo192.png',
      catelogId: i === 0 ? child.id : parent.id,
    });
  }

  await page.goto('/');
  const toolbarButton = page.getByTestId('theme-switcher-btn');
  const overflows = () => page.evaluate(() => document.documentElement.scrollHeight > innerHeight);
  await expect(page.getByTestId('tool-card')).toHaveCount(24);
  expect(await overflows()).toBe(true);
  const before = await toolbarButton.boundingBox();

  await page.getByRole('button', { name: '工具集合' }).click();
  await page.getByRole('button', { name: '精选工具' }).click();
  await expect(page.getByTestId('tool-card')).toHaveCount(1);
  expect(await overflows()).toBe(false);
  expect(await toolbarButton.boundingBox()).toEqual(before);

  await page.getByRole('button', { name: '全部工具' }).click();
  await expect(page.getByTestId('tool-card')).toHaveCount(24);
  expect(await toolbarButton.boundingBox()).toEqual(before);
});
