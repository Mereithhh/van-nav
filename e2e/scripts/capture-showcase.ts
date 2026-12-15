import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { startIsolatedVanNav } from '../lib/server.ts';

const repoRoot = path.resolve(import.meta.dirname, '../..');
const imagesDir = path.join(repoRoot, 'images');

function svgDataUri(bg: string, label: string, fg = '#ffffff'): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${bg}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="${fg}" font-family="-apple-system,BlinkMacSystemFont,sans-serif" font-size="28" font-weight="700">${label}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

async function seedShowcaseData(srv: Awaited<ReturnType<typeof startIsolatedVanNav>>) {
  const dev = await srv.client.addCatelog({ name: '工程研发', sort: 1 });
  const cloud = await srv.client.addCatelog({ name: '云原生', parentId: dev.id, sort: 1 });
  const git = await srv.client.addCatelog({ name: '代码与文档', parentId: dev.id, sort: 2 });
  const ai = await srv.client.addCatelog({ name: 'AI 工作流', sort: 2 });
  const nas = await srv.client.addCatelog({ name: '自托管 NAS', sort: 3 });
  const design = await srv.client.addCatelog({ name: '设计效率', sort: 4 });

  const tools = [
    {
      name: 'GitHub',
      url: 'https://github.com',
      catelogId: git.id,
      catelog: '代码与文档',
      tags: ['代码', '开源'],
      shortCode: 'gh',
      desc: '代码托管、Actions CI 与开源协作平台',
      logo: svgDataUri('#18181b', 'GH'),
      sort: 1,
    },
    {
      name: 'Kubernetes 控制台',
      url: 'https://k8s.example.com',
      internalUrl: 'http://10.0.10.2:6443',
      catelogId: cloud.id,
      catelog: '云原生',
      tags: ['K8S', '运维'],
      shortCode: 'k8s',
      desc: '生产与测试集群工作负载监控面板',
      logo: svgDataUri('#2563eb', 'K8'),
      sort: 2,
    },
    {
      name: 'Grafana 监控',
      url: 'https://grafana.example.com',
      internalUrl: 'http://10.0.10.8:3000',
      catelogId: cloud.id,
      catelog: '云原生',
      tags: ['监控', 'SRE'],
      shortCode: 'graf',
      openMode: 'iframe' as const,
      desc: 'Prometheus 指标大盘、告警与链路追踪',
      logo: svgDataUri('#ea580c', 'GF'),
      sort: 3,
    },
    {
      name: 'Cloudflare',
      url: 'https://dash.cloudflare.com',
      catelogId: cloud.id,
      catelog: '云原生',
      tags: ['DNS', '边缘网络'],
      shortCode: 'cf',
      desc: '域名解析、CDN 加速与 Zero Trust 隧道',
      logo: svgDataUri('#f97316', 'CF'),
      sort: 4,
    },
    {
      name: 'Claude',
      url: 'https://claude.ai',
      catelogId: ai.id,
      catelog: 'AI 工作流',
      tags: ['LLM', '编程'],
      shortCode: 'ai',
      desc: '日常深度思考、架构评审与代码协作助手',
      logo: svgDataUri('#c2410c', 'CL'),
      sort: 5,
    },
    {
      name: 'OpenRouter',
      url: 'https://openrouter.ai',
      catelogId: ai.id,
      catelog: 'AI 工作流',
      tags: ['API', 'LLM'],
      desc: '多模型统一路由与用量计费控制台',
      logo: svgDataUri('#4f46e5', 'OR'),
      sort: 6,
    },
    {
      name: '群晖 DSM',
      url: '',
      internalUrl: 'http://192.168.1.20:5000',
      catelogId: nas.id,
      catelog: '自托管 NAS',
      tags: ['存储', '内网'],
      shortCode: 'nas',
      desc: '家庭数据备份、Docker 容器与相册管理（纯内网）',
      logo: svgDataUri('#0284c7', 'DS'),
      sort: 7,
    },
    {
      name: 'Home Assistant',
      url: 'https://ha.example.com',
      internalUrl: 'http://192.168.1.30:8123',
      catelogId: nas.id,
      catelog: '自托管 NAS',
      tags: ['智能家居', '自动化'],
      shortCode: 'ha',
      desc: '全屋传感器状态与自动化场景控制中枢',
      logo: svgDataUri('#0891b2', 'HA'),
      sort: 8,
    },
    {
      name: 'Figma',
      url: 'https://www.figma.com',
      catelogId: design.id,
      catelog: '设计效率',
      tags: ['UI', '原型'],
      shortCode: 'fig',
      desc: '界面设计系统、组件库与交互原型协作',
      logo: svgDataUri('#7c3aed', 'FG'),
      sort: 9,
    },
    {
      name: 'Linear',
      url: 'https://linear.app',
      catelogId: git.id,
      catelog: '代码与文档',
      tags: ['排期', '项目'],
      desc: '高效率需求追踪与迭代看板',
      logo: svgDataUri('#4338ca', 'LN'),
      sort: 10,
    },
    {
      name: 'Excalidraw',
      url: 'https://excalidraw.com',
      catelogId: design.id,
      catelog: '设计效率',
      tags: ['白板', '架构图'],
      openMode: 'iframe' as const,
      desc: '手绘风格系统架构图与即时白板工具',
      logo: svgDataUri('#059669', 'EX'),
      sort: 11,
    },
    {
      name: 'Tailscale',
      url: 'https://login.tailscale.com/admin',
      catelogId: nas.id,
      catelog: '自托管 NAS',
      tags: ['组网', 'VPN'],
      desc: '跨设备 WireGuard 加密私网互联管理台',
      logo: svgDataUri('#334155', 'TS'),
      sort: 12,
    },
  ];

  for (const t of tools) {
    await srv.client.addTool(t);
  }
  await srv.client.addApiToken('chrome-extension');
}

async function combineSplitDiagonal(lightPath: string, darkPath: string, outPath: string, width: number, height: number) {
  const lightB64 = (await fs.readFile(lightPath)).toString('base64');
  const darkB64 = (await fs.readFile(darkPath)).toString('base64');

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    await page.setContent(`
      <!doctype html>
      <html>
        <body style="margin:0;overflow:hidden;position:relative;width:${width}px;height:${height}px;background:#000;">
          <img src="data:image/png;base64,${lightB64}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;" />
          <img src="data:image/png;base64,${darkB64}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;clip-path:polygon(58% 0, 100% 0, 100% 100%, 42% 100%);" />
          <svg width="${width}" height="${height}" style="position:absolute;inset:0;pointer-events:none;">
            <line x1="${width * 0.58}" y1="0" x2="${width * 0.42}" y2="${height}" stroke="rgba(255,255,255,0.45)" stroke-width="2" />
          </svg>
        </body>
      </html>
    `);
    await page.screenshot({ path: outPath });
  } finally {
    await browser.close();
  }
}

async function combineThemeGrid(paths: Array<{ label: string; file: string }>, outPath: string) {
  const tiles = await Promise.all(
    paths.map(async (p) => ({
      label: p.label,
      b64: (await fs.readFile(p.file)).toString('base64'),
    })),
  );
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 920 }, deviceScaleFactor: 2 });
    await page.setContent(`
      <!doctype html>
      <html>
        <body style="margin:0;padding:24px;background:#0f1117;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;box-sizing:border-box;">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;height:100%;">
            ${tiles
              .map(
                (t) => `
              <div style="display:flex;flex-direction:column;border-radius:14px;overflow:hidden;border:1px solid rgba(255,255,255,0.12);background:#161922;">
                <div style="padding:10px 14px;font-size:13px;font-weight:600;color:#e5e7eb;display:flex;justify-content:space-between;">
                  <span>${t.label}</span>
                </div>
                <img src="data:image/png;base64,${t.b64}" style="width:100%;height:390px;object-fit:cover;object-position:top;display:block;" />
              </div>`,
              )
              .join('')}
          </div>
        </body>
      </html>
    `);
    await page.screenshot({ path: outPath });
  } finally {
    await browser.close();
  }
}

async function main() {
  await fs.mkdir(imagesDir, { recursive: true });
  const srv = await startIsolatedVanNav();
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'van-nav-showcase-'));

  try {
    await seedShowcaseData(srv);

    const browser = await chromium.launch({ headless: true });
    try {
      // 1. PC Classic Light & Dark (1440x900)
      const pc = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
      await pc.goto(srv.baseUrl);
      await pc.waitForSelector('[data-testid="tool-card"]');
      // Expand nested category once to verify, then return to all for hero shot
      await pc.evaluate(() => {
        document.documentElement.setAttribute('data-preset', 'classic');
        document.documentElement.setAttribute('data-theme', 'light');
      });
      await pc.waitForTimeout(250);
      await pc.screenshot({ path: path.join(imagesDir, 'pc-light.png'), animations: 'disabled' });

      await pc.evaluate(() => {
        document.documentElement.setAttribute('data-preset', 'classic');
        document.documentElement.setAttribute('data-theme', 'dark');
      });
      await pc.waitForTimeout(250);
      await pc.screenshot({ path: path.join(imagesDir, 'pc-dark.png'), animations: 'disabled' });

      // Capture 4 alternate themes for theme system grid
      const themeShots: Array<{ label: string; file: string }> = [];
      for (const item of [
        { id: 'studio', theme: 'light', label: 'Studio 工作台（左侧多级树 · 浅色）' },
        { id: 'editorial', theme: 'light', label: 'Warm Editorial 暖纸刊物（顶部横栏 · 浅色）' },
        { id: 'glass', theme: 'dark', label: 'Spatial Glass 空间磨砂（顶部横栏 · 暗色）' },
        { id: 'terminal', theme: 'dark', label: 'Mission Terminal 极客终端（左侧多级树 · 暗色）' },
      ]) {
        await pc.evaluate(
          ([preset, mode]) => {
            window.localStorage.setItem('vn_theme_preset_override', preset);
            window.localStorage.setItem('vn_theme_mode', mode);
          },
          [item.id, item.theme],
        );
        await pc.reload();
        await pc.waitForSelector('[data-testid="tool-card"]');
        await pc.waitForTimeout(300);
        const f = path.join(tmpDir, `theme-${item.id}.png`);
        await pc.screenshot({ path: f, animations: 'disabled' });
        themeShots.push({ label: item.label, file: f });
      }

      // Reset to Classic Light for Pad, Phone, Login, Admin
      await pc.evaluate(() => {
        window.localStorage.removeItem('vn_theme_preset_override');
        window.localStorage.setItem('vn_theme_mode', 'light');
      });

      // 2. Pad (1024x768)
      await pc.setViewportSize({ width: 1024, height: 768 });
      await pc.reload();
      await pc.waitForSelector('[data-testid="tool-card"]');
      await pc.waitForTimeout(250);
      await pc.screenshot({ path: path.join(imagesDir, 'pad-light.png'), animations: 'disabled' });
      await pc.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await pc.waitForTimeout(250);
      await pc.screenshot({ path: path.join(imagesDir, 'pad-dark.png'), animations: 'disabled' });

      // 3. Phone (390x844)
      await pc.setViewportSize({ width: 390, height: 844 });
      await pc.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
      await pc.waitForTimeout(250);
      await pc.screenshot({ path: path.join(imagesDir, 'phone-light.png'), animations: 'disabled' });
      await pc.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await pc.waitForTimeout(250);
      await pc.screenshot({ path: path.join(imagesDir, 'phone-dark.png'), animations: 'disabled' });

      // 4. Login & Admin Console (1440x900)
      await pc.setViewportSize({ width: 1440, height: 900 });
      await pc.evaluate(() => {
        window.localStorage.setItem('vn_theme_mode', 'light');
        document.documentElement.setAttribute('data-theme', 'light');
      });
      await pc.goto(`${srv.baseUrl}/login`);
      await pc.waitForSelector('[data-testid="login-submit"]');
      await pc.waitForTimeout(200);
      await pc.screenshot({ path: path.join(imagesDir, 'login.png'), animations: 'disabled' });

      await pc.getByTestId('login-username').fill('admin');
      await pc.getByTestId('login-password').fill('admin');
      await pc.getByTestId('login-submit').click();
      await pc.waitForURL(/\/admin\/tools/);
      // Reload once so the transient login toast does not cover bottom table rows
      await pc.reload();
      await pc.waitForSelector('[data-testid="admin-nav-bookmarks"]');
      await pc.waitForTimeout(300);
      await pc.screenshot({ path: path.join(imagesDir, 'admin.png'), animations: 'disabled' });

      await pc.getByTestId('admin-nav-bookmarks').click();
      await pc.waitForTimeout(300);
      await pc.screenshot({ path: path.join(imagesDir, 'admin-bookmarks.png'), animations: 'disabled' });

      await pc.getByTestId('admin-nav-settings').click();
      await pc.waitForTimeout(300);
      await pc.screenshot({ path: path.join(imagesDir, 'admin-settings.png'), animations: 'disabled' });

      await combineThemeGrid(themeShots, path.join(imagesDir, 'themes-preview.png'));
    } finally {
      await browser.close();
    }

    // 5. Combined diagonal previews (matching classic Van Nav README aesthetics)
    await combineSplitDiagonal(
      path.join(imagesDir, 'pc-light.png'),
      path.join(imagesDir, 'pc-dark.png'),
      path.join(imagesDir, 'pc_preview.png'),
      1440,
      900,
    );
    await combineSplitDiagonal(
      path.join(imagesDir, 'pad-light.png'),
      path.join(imagesDir, 'pad-dark.png'),
      path.join(imagesDir, 'pad_preview.png'),
      1024,
      768,
    );
    await combineSplitDiagonal(
      path.join(imagesDir, 'phone-light.png'),
      path.join(imagesDir, 'phone-dark.png'),
      path.join(imagesDir, 'phone_preview.png'),
      390,
      844,
    );

    // 6. Real Chrome MV3 Extension Popup & Options screenshots
    const extPath = path.join(repoRoot, 'apps/extension/.output/chrome-mv3');
    const profileDir = path.join(tmpDir, 'ext-profile');
    const extContext = await chromium.launchPersistentContext(profileDir, {
      channel: 'chromium',
      headless: true,
      deviceScaleFactor: 2,
      args: [`--disable-extensions-except=${extPath}`, `--load-extension=${extPath}`],
    });
    try {
      let [sw] = extContext.serviceWorkers();
      if (!sw) sw = await extContext.waitForEvent('serviceworker', { timeout: 15_000 });
      const extId = sw.url().split('/')[2];
      const all = await srv.client.getAdminAll();
      const tokenVal = all.tokens[0]?.value || '';

      const optPage = await extContext.newPage();
      await optPage.setViewportSize({ width: 920, height: 900 });
      await optPage.goto(`chrome-extension://${extId}/options.html`);
      await optPage.getByTestId('ext-input-baseurl').fill(srv.baseUrl);
      await optPage.getByTestId('ext-input-token').fill(tokenVal);
      await optPage.getByTestId('ext-save-test-btn').click();
      await optPage.waitForSelector('[data-testid="ext-options-notice"]');
      await optPage.evaluate(() => window.scrollTo(0, 0));
      await optPage.waitForTimeout(250);
      await optPage.screenshot({
        path: path.join(imagesDir, 'extension-options.png'),
        fullPage: true,
        animations: 'disabled',
      });

      const popPage = await extContext.newPage();
      await popPage.setViewportSize({ width: 380, height: 540 });
      await popPage.goto(`chrome-extension://${extId}/popup.html`);
      await popPage.waitForSelector('[data-testid="ext-tab-save"]');
      await popPage.waitForTimeout(250);
      // Fill realistic webpage metadata instead of the chrome-extension:// tab URL
      const inputs = popPage.locator('form input');
      await inputs.nth(0).fill('Van Nav — 现代个人导航与书签同步');
      await inputs.nth(1).fill('https://github.com/Mereithhh/van-nav');
      await inputs.nth(2).fill('导航, 开源, 书签同步');
      await popPage.locator('summary').click();
      await inputs.nth(3).fill('vannav');
      await inputs.nth(4).fill('轻量单二进制个人导航站 + 跨浏览器双向书签同步');
      await popPage.waitForTimeout(150);
      await popPage.screenshot({ path: path.join(imagesDir, 'extension-popup.png'), animations: 'disabled' });
    } finally {
      await extContext.close();
    }

    console.log('[showcase] All v3.2 screenshots captured into images/');
  } finally {
    await srv.stop();
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
