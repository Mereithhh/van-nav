import { expect, test } from '../lib/playwright/suite.ts';

test('[P1] homepage recovers once, respects IME, and restores keyboard focus', async ({ page, server }) => {
  await server.client.addTool({ name: '输入法测试', url: 'https://ime.example.org' });
  let requests = 0;
  await page.route('**/api/', (route) => ++requests === 1
    ? route.fulfill({ status: 503, json: { success: false, message: '暂时离线' } })
    : route.continue());
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('暂时离线');
  await page.getByText('重新加载').click();
  await expect(page.getByText('输入法测试', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    window.open = () => { document.body.dataset.opened = 'yes'; return null; };
  });
  const search = page.getByTestId('home-search-input');
  await search.press('Enter');
  await search.fill('输入法测试');
  await search.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true });
  await expect(page.locator('body')).not.toHaveAttribute('data-opened', 'yes');
  await page.getByRole('button', { name: '清空搜索' }).click();
  await expect(search).toBeFocused();
  await search.press('Control+k');
  const input = page.getByTestId('command-palette-input');
  await expect(input).toBeFocused();
  await input.press('ArrowUp');
  await expect(page.locator('[data-result]').last()).toBeInViewport();
  await input.press('Escape');
  await expect(search).toBeFocused();
  const theme = page.getByTestId('theme-switcher-btn');
  await theme.click();
  await page.keyboard.press('Escape');
  await expect(theme).toHaveAttribute('aria-expanded', 'false');
  await expect(theme).toBeFocused();
  await page.getByTestId('tool-card').filter({ hasText: '输入法测试' }).hover();
  await page.getByRole('button', { name: '复制 输入法测试 链接' }).click();
  await expect(page.getByRole('status').first()).toBeVisible();
  expect(requests).toBe(2);
});

test('[P1] admin retries without logout, limits selection and keeps all tabs usable at 320px', async ({ page, server }) => {
  await server.client.addTool({ name: 'FilterAlpha', url: 'https://alpha.example.org' });
  await server.client.addTool({ name: 'FilterBeta', url: 'https://beta.example.org' });
  await page.goto('/admin/categories');
  await page.getByTestId('login-password').fill('admin');
  await page.route('**/api/admin/all', (route) => route.fulfill({ status: 503, body: 'offline' }), { times: 1 });
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/admin\/categories/);
  await page.getByText('重新加载').click();
  await expect(page.getByTestId('add-catelog-btn')).toBeVisible();
  await page.getByTestId('admin-nav-tools').click();
  const query = page.getByPlaceholder('搜索名称、网址、标签、短链…');
  await query.fill('FilterAlpha');
  await page.getByLabel('全选').check();
  await expect(page.getByText('删除已选 (1)')).toBeVisible();
  await query.fill('FilterBeta');
  await expect(page.getByLabel('全选')).not.toBeChecked();
  await expect(page.getByText(/删除已选/)).toHaveCount(0);
  await query.fill('doesntmatchanything');
  await expect(page.getByRole('button', { name: '检测死链' })).toBeDisabled();
  await query.fill('FilterAlpha');
  await page.setViewportSize({ width: 320, height: 680 });
  for (const tab of ['tools', 'categories', 'bookmarks', 'search-engines', 'tokens', 'settings']) {
    await page.getByTestId('admin-nav-' + tab).click();
    await expect(page).toHaveURL(new RegExp('/admin/' + tab + '$'));
    await expect(page.getByTestId('admin-nav-' + tab)).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('main h2').first()).toBeVisible();
    if (tab === 'tools') {
      const edit = page.getByRole('button', { name: '编辑工具 FilterAlpha' });
      const box = await edit.boundingBox();
      expect(box && box.x + box.width).toBeLessThanOrEqual(320);
    }
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect.soft(width, tab).toBeLessThanOrEqual(320);
    if (process.env.VAN_NAV_CAPTURE_DIR) {
      await page.screenshot({ animations: 'disabled', path: process.env.VAN_NAV_CAPTURE_DIR + '/' + tab + '.png' });
    }
  }
  await page.getByText('立即修改 →').click();
  await expect(page.locator('#account-security')).toBeInViewport();
  await page.getByTestId('setting-admin-path').fill('review-dashboard/');
  await page.getByTestId('save-settings-btn').click();
  await expect(page).toHaveURL(/\/review-dashboard\/settings$/);
  await page.getByTestId('setting-admin-path').fill('/admin');
  await page.getByTestId('save-settings-btn').click();
  await expect(page).toHaveURL(/\/admin\/settings$/);
});

test('[P1] link checks distinguish redirects from broken links before bulk deletion (#131)', async ({ page, server }) => {
  const ok = await server.client.addTool({ name: 'ProbeOK', url: 'https://old.example.org' });
  const pending = await server.client.addTool({ name: 'ProbePending', url: 'https://slow.example.org' });
  const broken = await server.client.addTool({ name: 'Probe404', url: 'https://broken.example.org' });
  await page.goto('/admin/tools');
  await page.getByTestId('login-password').fill('admin');
  await page.getByTestId('login-submit').click();
  await page.getByPlaceholder('搜索名称、网址、标签、短链…').fill('Probe');
  await page.getByLabel('全选').check();
  await page.route('**/api/admin/checkLinks', (route) => route.fulfill({
    json: { success: true, data: { total: 3, alive: 1, unverified: 1, dead: 1, results: [
      { id: ok.id, alive: true, statusCode: 200, redirectHost: 'new.example.org', latencyMs: 12 },
      { id: pending.id, alive: false, unverified: true, redirectHost: 'slow.example.net', error: 'timeout' },
      { id: broken.id, alive: false, statusCode: 404, error: '404 Not Found' },
    ] } },
  }));
  await page.getByRole('button', { name: '检测死链' }).click();
  await expect(page.getByText('跳转至 new.example.org')).toBeVisible();
  await expect(page.getByText('待复查', { exact: true })).toBeVisible();
  await expect(page.getByLabel('选择 ProbeOK')).not.toBeChecked();
  await expect(page.getByLabel('选择 ProbePending')).not.toBeChecked();
  await expect(page.getByLabel('选择 Probe404')).toBeChecked();
  await expect(page.getByText('删除已选 (1)')).toBeVisible();

  await page.route('**/api/admin/checkLinks', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ toolIds: [pending.id], timeoutSeconds: 30 });
    await route.fulfill({ json: { success: true, data: { total: 1, alive: 1, dead: 0, unverified: 0,
      results: [{ id: pending.id, alive: true, statusCode: 200, redirectHost: 'retry.example.org', latencyMs: 15 }],
    } } });
  }, { times: 1 });
  await page.getByLabel('死链检测超时秒数').selectOption('30');
  await page.getByRole('button', { name: '重新检测待复查项 (1)' }).click();
  await expect(page.getByText('跳转至 retry.example.org')).toBeVisible();
  await expect(page.getByText('跳转至 new.example.org')).toBeVisible();
  await expect(page.getByText('404 Not Found')).toBeVisible();
  await expect(page.getByLabel('选择 Probe404')).toBeChecked();
  await expect(page.getByText('待复查', { exact: true })).toHaveCount(0);
});

test('[P0] guests leave a hidden branch without losing their search (#130)', async ({ page, server }) => {
  const parent = await server.client.addCatelog({ name: '分支父级' });
  const child = await server.client.addCatelog({ name: '分支子级', parentId: parent.id });
  const sibling = await server.client.addCatelog({ name: '另一个分类' });
  const link = { name: '分支示例 A', url: 'https://a.example.org', catelogId: child.id };
  const { id } = await server.client.addTool(link);
  await server.client.addTool({ name: '分支示例 B', url: 'https://b.example.org', catelogId: sibling.id });
  await page.goto('/');
  const search = page.getByTestId('home-search-input');
  await search.fill('分支示例');
  const parentButton = page.getByRole('button', { name: '分支父级', exact: true });
  await parentButton.click();
  await page.getByRole('button', { name: '分支子级', exact: true }).click();
  await expect(page.getByTestId('tool-card')).toHaveCount(1);
  await server.client.updateTool({ ...link, id, hide: true });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(parentButton).toHaveCount(0);
  await expect(page.getByRole('button', { name: '全部工具', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(search).toHaveValue('分支示例');
  await expect(page.getByTestId('tool-card')).toContainText('分支示例 B');
});

test('[P0] official Chrome store opens directly and pairing works from a fresh admin', async ({ page }) => {
  const store = 'https://chromewebstore.google.com/detail/miaeloiglifaghkgfnhhldljgdfoeffn';
  await page.goto('/');
  await expect(page.locator('footer').getByRole('link', { name: '安装 Chrome 扩展' })).toHaveAttribute('href', store);
  await page.goto('/admin/bookmarks');
  await page.getByTestId('login-password').fill('admin');
  await page.getByTestId('login-submit').click();
  await expect(page.locator('nav').getByRole('link', { name: '安装 Chrome 扩展' })).toHaveAttribute('href', store);
  const install = page.getByRole('link', { name: '从 Chrome 应用商店安装', exact: true });
  await expect(install).toHaveAttribute('rel', 'noopener noreferrer');
  await page.context().route(store, (route) => route.fulfill({ body: 'Store' }));
  const [tab] = await Promise.all([page.waitForEvent('popup'), install.click()]);
  await expect(tab).toHaveURL(store);
  await tab.close();
  await page.getByRole('link', { name: '创建配对令牌' }).click();
  await expect(page.getByRole('link', { name: '从 Chrome 应用商店安装官方扩展' })).toHaveAttribute('href', store);
  await page.getByPlaceholder(/输入 Token 备注/).fill('Chrome-test');
  await page.getByTestId('create-token-btn').click();
  await expect(page.getByText('Chrome-test', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: '「书签导入与同步」' }).click();
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => {
      const json = JSON.parse(text);
      if (json.baseUrl === location.origin && json.token) document.body.dataset.paired = 'yes';
    } } });
  });
  await page.getByRole('button', { name: '一键复制扩展配对 JSON' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-paired', 'yes');
});

test.describe('phone touch interactions', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 680 } });
  test('[P1] theme menu fits, duplicate category names stay separate and card actions are tappable', async ({ page, server }) => {
    for (const section of ['Department A', 'Department B']) {
      const root = await server.client.addCatelog({ name: section });
      const leaf = await server.client.addCatelog({ name: 'Docs', parentId: root.id });
      await server.client.addTool({
        name: section + ' help', url: 'https://docs.example.org/' + root.id,
        internalUrl: 'https://internal.example.org/' + root.id, catelogId: leaf.id, catelog: 'Docs',
      });
    }
    await page.goto('/');
    await expect(page.getByTestId('tool-card').first()).toBeVisible();
    await page.getByTestId('theme-switcher-btn').tap();
    const studio = page.getByTestId('quick-preset-studio');
    await expect(studio).toBeInViewport({ ratio: 1 });
    await studio.tap();
    await page.getByRole('button', { name: /Department A/ }).first().tap();
    await expect(page.getByTestId('tool-card')).toHaveCount(1);
    const copy = page.getByRole('button', { name: '复制 Department A help 链接' });
    await expect(copy).toBeVisible();
    expect((await copy.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    if (process.env.VAN_NAV_CAPTURE_DIR) {
      await page.screenshot({ animations: 'disabled', path: process.env.VAN_NAV_CAPTURE_DIR + '/touch.png' });
    }
    await copy.tap();
    await expect(page.getByRole('status').first()).toBeVisible();
  });
});

test('[P0] live bookmarks preserve filters and admin shortcut respects hideAdmin', async ({ page, server }) => {
  await server.client.addTool({ name: '同步样本一', url: 'https://first.example.org' });
  await page.goto('/');
  await expect(page.getByTestId('admin-entry-link')).toBeVisible();
  const search = page.getByTestId('home-search-input');
  await search.fill('同步样本');
  await expect(page.getByTestId('tool-card')).toHaveCount(1);
  await server.client.addTool({ name: '同步样本二', url: 'https://second.example.org' });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByTestId('tool-card')).toHaveCount(2);
  await expect(search).toHaveValue('同步样本');
  await search.blur();
  await page.keyboard.press('Alt+Shift+a');
  await expect(page).toHaveURL(/\/login$/);
  const {setting} = await server.client.getAdminAll();
  await server.client.updateSetting({...setting,hideAdmin:true});
  await page.goto('/');
  await expect(page.getByTestId('tool-card').filter({ hasText: '同步样本二' })).toBeVisible();
  await expect(page.getByTestId('admin-entry-link')).toHaveCount(0);
  await page.keyboard.press('Alt+Shift+a');
  await expect(page).toHaveURL(/\/$/);
  await server.client.updateSetting(setting);
});

test('[P0] published release and deployed update have separate non-destructive actions', async ({page}) => {
  let loads = 0;
  await page.route('**/api/admin/all', route => {
    loads++;
    return route.continue();
  });
  const current = (await (await page.request.get('/api/version')).json()).data.version;
  await page.route('**/api/admin/updates*', route => route.fulfill({json:{success:true,data:{current, latest:'9.8.7',available:true}}}));
  await page.goto('/login');
  await page.getByTestId('login-password').fill('admin');
  await page.getByTestId('login-submit').click();
  await expect(page.getByText('发现新版本 v9.8.7')).toBeVisible();
  await page.getByText('稍后提醒').click();
  await expect(page.getByText('发现新版本 v9.8.7')).toHaveCount(0);
  await page.getByTestId('admin-nav-settings').click();
  await expect(page.getByText('检查更新')).toBeVisible();
  const input = page.locator('#settings-main-form input[type=text],#settings-main-form input:not([type])').first();
  await input.fill('未保存修改');
  await page.route('**/api/version', route => route.fulfill({json:{success:true,data:{version:'9.8.7'}}}));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const deployment = page.getByTestId('deployment-ready');
  await expect(deployment).toBeVisible();
  await deployment.getByText('稍后').click();
  await expect(deployment).toHaveCount(0);
  await expect(input).toHaveValue('未保存修改');
  expect(loads).toBe(1);
});
