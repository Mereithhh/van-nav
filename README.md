# Van Nav v3.0

一个现代化、轻量、单二进制开箱即用的个人导航站与跨浏览器书签同步中枢。

核心能力：
- **多级嵌套分类 + 多标签（Tag）**：完整对应浏览器书签文件夹树，支持任意层级嵌套与跨分类标签筛选。
- **跨浏览器扩展 & 双向增量书签同步**：内置 WXT 扩展（一键构建 Chrome / Edge / Brave / Arc / Firefox / Safari），支持三方合并双向同步、冲突策略选择、一键 JSON 配对、地址栏 Omnibox (`vn 关键词`) 与 `Alt+Shift+V` 快捷收藏。
- **Netscape HTML 书签导入 / 导出**：直接拖拽导入 Chrome / Edge / Firefox / Safari 导出的 `.html` 书签并预览层级结构。
- **语义化 Design System（4 套内置主题预设）**：彻底去除 Ant Design，基于 Tailwind v4 + Radix UI + `--vn-*` 语义 Token 重写前后台，内置 `Studio Precision`、`Warm Editorial`、`Spatial Glass`、`Mission Terminal` 4 套主题且前后台完整支持明暗切换。
- **安全与高级能力**：自定义管理后台路径（旧 `/admin` 自动 404）、自定义短链 `/s/:slug`（支持 `?mode=internal`）、页内 iframe 嵌入（自动探测 `X-Frame-Options` / CSP 并提供降级打开）、外网/内网双地址切换、PC 列数与图标加载模式（缓存 / 直链 / 无图）、死链巡检、隐私模式。
- **多数据库驱动**：默认零配置纯 Go SQLite，也支持通过 `--db-driver mysql --db-dsn ...` 接入 MySQL / MariaDB。
- **原生 MCP Server（10 个工具）**：支持 Streamable HTTP (`/mcp`) 与 `--mcp-stdio`，供 Claude Code / Cursor / Antigravity 直接管理书签、导入 HTML 与查看同步状态。

## 快速部署

### Docker（默认 SQLite）

```bash
docker run -d --name tools --restart always \
  -p 6412:6412 \
  -v /path/to/your/data:/app/data \
  mereith/van-nav:latest
```

### 使用 MySQL / MariaDB 与自定义管理后台路径

```bash
./van-nav \
  --port 6412 \
  --db-driver mysql \
  --db-dsn "user:pass@tcp(127.0.0.1:3306)/vannav?charset=utf8mb4&parseTime=true" \
  --admin-path /manage-x9k2
```

也可通过环境变量配置：`VAN_NAV_DB_DRIVER`、`VAN_NAV_DB_DSN`、`VAN_NAV_ADMIN_PATH`。

## 跨浏览器扩展安装与配对

扩展源码位于 [apps/extension](apps/extension)，共享 `@van-nav/contracts` 协议与同步引擎：

```bash
pnpm install
pnpm build:ext
# 产物位置：
# - Chrome / Edge / Brave / Arc: apps/extension/.output/chrome-mv3
# - Firefox:                     apps/extension/.output/firefox-mv2
# - Safari:                      apps/extension/.output/safari-mv2 (macOS 可运行 scripts/package-safari.sh 生成 Xcode 工程)
```

配对步骤：登录 Van Nav 后台 → **书签导入与同步** → 点击「一键复制扩展配对 JSON」→ 在扩展设置页粘贴解析并测试连接即可。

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
