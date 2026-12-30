import { expect, test } from '../lib/playwright/suite.ts';

test('[P1] card actions leave the bookmark title clickable on hover and keyboard focus (#138)', async ({ page, server }) => {
  const name = 'Long bookmark title that fills the card even on a wide display';
  const { id } = await server.client.addTool({ name, url: 'https://long-title.example.org', logo: '/logo192.png' });
  try {
    await page.goto('/');
    const card = page.getByTestId('tool-card').filter({ hasText: name });
    const title = card.getByRole('heading', { name });
    const copy = card.getByRole('button', { name: '复制 ' + name + ' 链接' });
    const actions = card.locator('.vn-card-actions');
    await expect(actions).toHaveCSS('opacity', '0');
    const height = await card.evaluate(el => el.getBoundingClientRect().height);
    await title.hover();
    await expect(actions).toHaveCSS('opacity', '1');
    expect(await title.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(rect.right - 2, rect.top + rect.height / 2));
    })).toBe(true);
    expect(await card.evaluate(el => el.getBoundingClientRect().height)).toBe(height);
    await page.mouse.move(0, 0);
    await expect(actions).toHaveCSS('opacity', '0');
    await copy.focus();
    await expect(actions).toHaveCSS('opacity', '1');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status').first()).toBeVisible();
  } finally {
    await server.client.deleteTool(id);
  }
});
