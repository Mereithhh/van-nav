# Van Nav

一个现代化、轻量、单二进制开箱即用的个人导航站与跨浏览器书签同步中枢。

**官方收藏同步扩展已上架，点此[从 Chrome 应用商店安装](https://chromewebstore.google.com/detail/miaeloiglifaghkgfnhhldljgdfoeffn)** · [在线体验](https://demo-tools.mereith.com/) · [配对教程](docs/extension-install.md#pairing)

浏览时一键收藏网页，在地址栏输入 `vn` 后按空格搜索书签。多台电脑连到同一个自建 Van Nav，即可同步指定文件夹。

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Mereithhh/van-nav)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FMereithhh%2Fvan-nav&env=VAN_NAV_DB_DSN,VAN_NAV_ADMIN_PASSWORD&envDescription=MySQL%20DSN%20and%20initial%20admin%20password%20%2812-72%20bytes%29%20for%20Van%20Nav&envLink=https%3A%2F%2Fgithub.com%2FMereithhh%2Fvan-nav%2Fblob%2Fmaster%2Fdocs%2Fquick-deploy.md)
[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Mereithhh/van-nav/tree/master/deploy/cloudflare)

没有数据库可选 **Render**（付费持久磁盘）。**Vercel**（容器 Beta）和 **Cloudflare**（Workers 付费套餐）需自备 MySQL。请先看[部署指南](docs/quick-deploy.md)，再确认平台费用。

![PC 经典主题明暗预览](./images/pc_preview.png)

核心能力：
- **多级嵌套分类 + 多标签（Tag）**：完整对应浏览器书签文件夹树，支持任意层级嵌套与跨分类标签筛选。
- **跨浏览器扩展 & 双向增量书签同步**：内置 WXT 扩展（一键构建 Chrome / Edge / Brave / Arc / Firefox / Safari），支持三方合并双向同步、冲突策略选择、一键 JSON 配对、地址栏 Omnibox (`vn 关键词`) 与 `Alt+Shift+V` 快捷收藏。
- **Netscape HTML 书签导入 / 导出**：直接拖拽导入 Chrome / Edge / Firefox / Safari 导出的 `.html` 书签并预览层级结构。
- **主题系统（默认经典主题，5 套可切换）**：彻底去除 Ant Design，基于 Tailwind v4 + Radix UI + `--vn-*` 语义 Token 重写前后台；默认提供 **经典主题 (`classic`)**（居中搜索框 + 顶部横向分类栏），可在后台或首页自由切换至 `Studio 工作台`、`Warm Editorial 暖纸刊物`、`Spatial Glass 空间磨砂`、`Mission Terminal 极客终端`，且前后台完整支持明暗切换。
- **安全、运维与高级能力**：`bcrypt` 密码哈希 + 防爆破登录限流 + SSRF 防护、自定义管理后台路径（旧 `/admin` 自动 404）、`/healthz` 健康检查与优雅停机、整站一键备份与还原、自定义短链 `/s/:slug`（支持 `?mode=internal`）、页内 iframe 嵌入（自动探测 `X-Frame-Options` / CSP 并提供降级打开）、外网/内网双地址切换（含纯内网工具）、Spotlight 命令面板（`⌘K`）与「最近常用」置顶、PC 列数与图标加载模式（缓存 / 直链 / 无图）、死链巡检、隐私模式。
- **全架构单二进制 + 多数据库驱动**：零配置纯 Go（`CGO_ENABLED=0`）单文件分发，全面支持 `amd64` / `arm64` / `arm` / `386` 以及 **`mips` / `mipsle` / `mips64` / `mips64le`（OpenWrt 等路由器设备）**；默认内置纯 Go SQLite，也支持 `--db-driver mysql --db-dsn ...` 接入 MySQL / MariaDB。
- **原生 MCP Server（10 个工具）**：支持 Streamable HTTP (`/mcp`) 与 `--mcp-stdio`，供 Claude Code / Cursor / Antigravity 直接管理书签、导入 HTML 与查看同步状态。

## 效果预览

### 5 套主题系统（默认经典主题 + 4 套可选风格）

![主题系统预览](./images/themes-preview.png)

### 多端响应式（平板 / 手机明暗自适应）

<table>
  <tr>
    <td width="70%"><img src="./images/pad_preview.png" alt="Pad 预览" /></td>
    <td width="30%"><img src="./images/phone_preview.png" alt="Phone 预览" /></td>
  </tr>
</table>

### 现代化管理后台 & 跨浏览器书签同步

<table>
  <tr>
    <td width="50%"><img src="./images/admin.png" alt="管理后台工具管理" /></td>
    <td width="50%"><img src="./images/admin-bookmarks.png" alt="书签导入与扩展配对中心" /></td>
  </tr>
</table>

<p align="center">
  <img src="./images/extension-popup.png" alt="浏览器扩展弹窗" width="320" />
</p>

## 快速部署

### 云端快捷部署

点击页首按钮，填写 `VAN_NAV_ADMIN_PASSWORD`，部署后在 `/admin` 使用 `admin` 登录。首次建库时使用此密码，重启不会重置。Vercel 和 Cloudflare 还需填写 `VAN_NAV_DB_DSN`。详见[配置示例和升级方式](docs/quick-deploy.md)。

### Docker（默认 SQLite）

公网部署请先设置初始密码。下面的命令从当前终端环境传入密码。

```bash
read -rs -p "Admin password (12-72 bytes): " VAN_NAV_ADMIN_PASSWORD
export VAN_NAV_ADMIN_PASSWORD
: "${VAN_NAV_ADMIN_PASSWORD:?请填写初始密码}"
docker run -d --name tools -e VAN_NAV_ADMIN_PASSWORD --restart always \
  -p 6412:6412 \
  -v /path/to/your/data:/app/data \
  mereith/van-nav:latest
```

### 二进制直接运行（含 OpenWrt / MIPS 路由器）

前往 [GitHub Releases](https://github.com/Mereithhh/van-nav/releases/latest) 下载对应架构的单二进制压缩包（支持 Linux `amd64` / `arm64` / `arm` / `386` / `mips` / `mipsle` / `mips64` / `mips64le`、macOS、Windows），解压后直接运行：

```bash
./van-nav --port 6412
```

### 使用 MySQL / MariaDB 与自定义管理后台路径

```bash
./van-nav \
  --port 6412 \
  --db-driver mysql \
  --db-dsn "user:pass@tcp(127.0.0.1:3306)/vannav?charset=utf8mb4&parseTime=true" \
  --admin-path /manage-x9k2
```

也可通过 `VAN_NAV_DB_DRIVER`、`VAN_NAV_DB_DSN`、`VAN_NAV_ADMIN_PATH` 和 `PORT` 配置。命令行参数优先。自托管不指定 `VAN_NAV_ADMIN_PASSWORD` 时，新库仍使用 `admin/admin`，请在开放公网前修改。

## 更新与快捷入口

- [设置 Chrome 主页和新标签页](docs/newtab.md) · [版本提示与在线更新](docs/updates.md)
- 首页使用 `Alt+Shift+A` 或右上角按钮进入管理后台，已配对的扩展弹窗也提供后台快捷入口。
- 导航首页自动同步最新书签。后端部署新版后会提示刷新，正在编辑时请先保存。

## 跨浏览器扩展安装与配对

1. 在后台点击「安装 Chrome 扩展」，或直接打开 [Chrome 应用商店](https://chromewebstore.google.com/detail/miaeloiglifaghkgfnhhldljgdfoeffn)，选择「添加至 Chrome」。Chrome 会自动更新扩展。
2. 登录自己的 Van Nav 后台，在「API Token / MCP」创建令牌，再到「书签导入与同步」点击「一键复制扩展配对 JSON」。
3. 点击工具栏中的 Van Nav，在弹窗里粘贴 JSON，核对站点后点击「配对并测试连接」。每台电脑单独配对，首次同步前先预览变更，再按需开启自动同步。

[其他浏览器和离线安装教程](docs/extension-install.md) · [GitHub Releases 下载 ZIP](https://github.com/Mereithhh/van-nav/releases/latest)

想在按下 `Ctrl+T` 或 `⌘T` 时打开导航，请另装 [Van Nav 新标签页](docs/newtab.md)。它可以和商店里的收藏同步扩展一起使用。

如需本地从源码构建：

```bash
pnpm install
pnpm build:ext
# 产物位置：apps/extension/.output/{chrome-mv3,firefox-mv2,safari-mv2}
```

## Monorepo 架构与开发命令

参考 `nexu-io/open-design` 工程范式组织：

- `packages/contracts`：前后端/扩展/E2E 共享的类型、分类树算法、Netscape HTML 解析/导出、三方书签同步规划器、HTTP 客户端。
- `design-systems/`：可移植设计语言主题包（`manifest.json` + `DESIGN.md` + `tokens.css`），由 `scripts/guard.ts` 校验 Token 契约与禁止硬编码色。
- `packages/ui`：基于 Radix UI 的语义 Token 原语组件库。
- `apps/web`：React 19 + Vite 6 + Tailwind v4 前后台应用（打包至 `public/` 由 Go 单二进制嵌入）。
- `apps/extension`：WXT 跨浏览器扩展。
- `e2e/`：分层端到端测试（Vitest 黑盒 API/MCP/同步 + Playwright 功能 UI + 4 主题多端视觉检查 + Chrome MV3 扩展实测）。

```bash
make test       # Go 竞态测试 + Guard 守卫 + 全仓 Typecheck + 单元测试
make build      # 构建 Web 并嵌入编译单文件二进制
make build-ext  # 构建 Chrome / Firefox / Safari 扩展
make test-e2e   # 运行 Vitest + Playwright UI + Visual + Extension 全量 E2E
```

## 原生 MCP Server（10 个内置工具）

```json
{
  "mcpServers": {
    "van-nav": {
      "type": "http",
      "url": "https://<your-domain>/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_API_TOKEN>"
      }
    }
  }
}
```

内置工具：`list_tools`、`search_tools`、`add_tool`、`update_tool`、`delete_tool`、`list_catelogs`、`manage_catelog`、`check_dead_links`、`import_bookmarks_html`、`get_sync_state`。

## License

MIT
