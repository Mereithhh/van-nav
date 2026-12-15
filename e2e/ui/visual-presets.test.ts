import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '../lib/playwright/suite.ts';

const PRESETS = ['classic', 'studio', 'editorial', 'glass', 'terminal'] as const;

test.describe('Visual & Responsive Audit across Design Presets', () => {
  test('[P1] renders all 5 presets in light & dark modes without console errors or horizontal overflow', async ({
    page,
    server,
  }) => {
    await server.client.addCatelog({ name: '核心服务', sort: 1 });
    await server.client.addTool({
      name: 'GitHub',
      url: 'https://github.com',
      catelog: '核心服务',
      tags: ['代码', '开源'],
      shortCode: 'gh',
      desc: '全球代码托管平台',
    });

    const consoleErrors: string[] = [];
    page.on('pageerror', (e) => consoleErrors.push(e.message));

    const outDir = path.resolve(import.meta.dirname, '../reports/visual-screenshots');
    await fs.mkdir(outDir, { recursive: true });

    for (const viewport of [
      { label: 'desktop', width: 1440, height: 900 },
      { label: 'mobile', width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/');
      await expect(page.getByTestId('tool-card').first()).toBeVisible();

      for (const preset of PRESETS) {
        for (const theme of ['light', 'dark'] as const) {
          await page.evaluate(
            ([p, t]) => {
              localStorage.setItem('vn_theme_preset_override', p);
              localStorage.setItem('vn_theme_mode', t);
            },
            [preset, theme],
          );
          await page.reload();
          await expect(page.getByTestId('tool-card').first()).toBeVisible();
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          await expect(page.locator('html')).toHaveAttribute('data-preset', preset);
          const layout = ['studio', 'terminal'].includes(preset) ? 'sidebar' : 'topnav';
          await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout', layout);
          await page.evaluate(() => document.fonts.ready);

          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
          );
          expect(overflow, `Horizontal overflow in ${viewport.label}/${preset}/${theme}`).toBe(
            false,
          );

          await page.screenshot({
            path: path.join(outDir, `${viewport.label}-${preset}-${theme}.png`),
            animations: 'disabled',
          });
        }
      }
    }

    expect(consoleErrors).toEqual([]);
  });
});
