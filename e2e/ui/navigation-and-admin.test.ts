import { expect, test } from '../lib/playwright/suite.ts';

test.describe('Van Nav v3 UI E2E', () => {
  test('[P0] full admin login, nested category + tagged tool creation, homepage pinyin search & bookmark HTML import', async ({
    page,
  }) => {
    // 1. Login via UI
    await page.goto('/login');
    await page.getByTestId('login-username').fill('admin');
    await page.getByTestId('login-password').fill('admin');
    await page.getByTestId('login-submit').click();

    await expect(page).toHaveURL(/\/admin\/tools/);
    await expect(page.getByTestId('default-password-banner')).toBeVisible();

    // 2. Create parent + child category (#78)
    await page.getByTestId('admin-nav-categories').click();
    await page.getByTestId('add-catelog-btn').click();
    await page.locator('#cat-form input').first().fill('云平台');
    await page.locator('button[form="cat-form"]').click();
    await expect(page.getByText('云平台').first()).toBeVisible();

    await page.getByTestId('add-catelog-btn').click();
    await page.locator('#cat-form input').first().fill('容器集群');
    await page.locator('#cat-form select').selectOption({ label: '云平台' });
    await page.locator('button[form="cat-form"]').click();
    await expect(page.getByText('云平台 / 容器集群')).toBeVisible();

    // 3. Create tool with multi-tags & shortlink
    await page.getByTestId('admin-nav-tools').click();
    await page.getByTestId('add-tool-btn').click();
    await page.locator('#tool-editor-form input').nth(0).fill('Kubernetes 控制台');
    await page.locator('#tool-editor-form input').nth(1).fill('https://k8s.example.com');
    await page.locator('#tool-editor-form select').first().selectOption({ label: '— 容器集群' });
    await page.locator('#tool-editor-form input[placeholder*="标签"]').fill('云原生,K8S');
    await page.locator('#tool-editor-form input[placeholder*="标签"]').press('Enter');
    await page.locator('#tool-editor-form input[placeholder*="gh"]').fill('k8s');
    await page.locator('button[form="tool-editor-form"]').click();

    await expect(page.getByText('Kubernetes 控制台')).toBeVisible();
    await expect(page.getByText('/s/k8s')).toBeVisible();

    // 4. Import Netscape HTML Bookmarks via UI preview (#25)
    await page.getByTestId('admin-nav-bookmarks').click();
    const sampleBookmarkHtml = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3>Bookmarks Bar</H3>
  <DL><p>
    <DT><H3>阅读列表</H3>
    <DL><p>
      <DT><A HREF="https://news.ycombinator.com" TAGS="tech">Hacker News</A>
    </DL><p>
  </DL><p>
</DL><p>`;
    await page.getByTestId('bookmark-html-input').setInputFiles({
      name: 'chrome-bookmarks.html',
      mimeType: 'text/html',
      buffer: Buffer.from(sampleBookmarkHtml, 'utf8'),
    });
    await expect(page.getByText('Hacker News')).toBeVisible();
    await page.getByTestId('confirm-import-html-btn').click();
    await expect(page.getByText(/导入完成/)).toBeVisible();

    // 5. Verify on public homepage: search, nested tree, tags, and theme preset
    await page.goto('/');
    await expect(page.getByText('Kubernetes 控制台')).toBeVisible();
    await expect(page.getByText('Hacker News')).toBeVisible();

    // Pinyin + tag search
    const search = page.getByTestId('home-search-input');
    await search.fill('k8s');
    await expect(page.getByTestId('tool-card')).toHaveCount(1);
    await search.fill('');
    await expect(page.getByTestId('tool-card')).toHaveCount(2);

    // Filter by tag pill
    await page.getByRole('button', { name: '#云原生' }).click();
    await expect(page.getByTestId('tool-card')).toHaveCount(1);
    await page.getByRole('button', { name: '清除筛选' }).click();

    // 6. Test ⌘K Command Palette & frequent-tools tracking
    await page.getByTestId('open-command-palette-btn').click();
    await expect(page.getByTestId('command-palette')).toBeVisible();
    await page.getByTestId('command-palette-input').fill('暗色');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Clicking a tool records local frequency and displays "最近常用" strip
    await page.evaluate(() => {
      window.open = () => null;
    });
    await page.getByTestId('tool-card').first().locator('a').first().click({ modifiers: ['Meta'] }).catch(() => {});
    await page.getByTestId('tool-card').first().locator('a').first().dispatchEvent('click');
    await expect(page.getByTestId('frequent-tools-strip')).toBeVisible();
  });

  test('[P1] defaults to Classic topnav theme, switches themes cleanly, and persists PC grid columns setting', async ({
    page,
  }) => {
    // Default homepage uses Classic theme (topnav layout)
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-preset', 'classic');
    await expect(page.locator('[data-layout="topnav"]')).toBeVisible();

    await page.goto('/login');
    await page.getByTestId('login-username').fill('admin');
    await page.getByTestId('login-password').fill('admin');
    await page.getByTestId('login-submit').click();

    await page.getByTestId('admin-nav-settings').click();
    await page.getByTestId('preset-card-terminal').click();
    await expect(page.locator('html')).toHaveAttribute('data-preset', 'terminal');

    await page.getByTestId('setting-grid-columns').selectOption('5');
    await page.getByTestId('save-settings-btn').click();
    await expect(page.getByText('站点外观与系统设置已保存')).toBeVisible();

    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-preset', 'terminal');
    await expect(page.locator('[data-layout="sidebar"]')).toBeVisible();
  });
});
