# Changelog

All notable changes to this project will be documented in this file.

## [3.5.2] - 2026-12-19

- 修复桌面端首页在「全部工具」和子分类之间切换时，顶部工具栏随滚动条出现或消失而左右移动的问题（#135）。

## [3.5.1] - 2026-12-18

- 官方收藏同步扩展已上架 [Chrome 应用商店](https://chromewebstore.google.com/detail/miaeloiglifaghkgfnhhldljgdfoeffn)。首页和后台可直接安装。首次连接可在扩展弹窗中粘贴配对 JSON，齿轮会打开独立设置页（#129）。
- 访客只看到有可见书签的分类和它们的上级分类。管理员仍可编辑空分类（#130）。
- 死链检测支持裸域名，显示跳转目标。超时和无法确认的跳转会标为「待复查」，可单独重试，不自动勾选删除（#131）。
- 后台可复制已有工具，修改后另存为新书签（#128）。

## [3.5.0] - 2026-12-16

- 新增独立的 [Chrome 新标签页扩展](docs/newtab.md)，支持连接自建站点、拼音和标签检索、分类筛选、键盘打开书签。
- 首页支持 `Alt+Shift+A` 进入后台。收藏扩展新增后台快捷按钮、Chrome 商店更新检查和就绪提示。
- 书签和分类变化可在首页就地刷新。后台可检查稳定版，有新部署时提示刷新。可选接入 [HTTPS 部署回调](docs/updates.md)。

## [3.4.0] - 2026-12-16

- 新增 [Render、Vercel 和 Cloudflare 快捷部署](docs/quick-deploy.md)。Render 使用 SQLite 持久磁盘，另两个模板要求外接 MySQL。
- 支持 `PORT` 和 `VAN_NAV_ADMIN_PASSWORD`。云端模板缺少必填项时停止启动，不覆盖已有管理员密码。
- MySQL 多实例首次建库互斥，冷启动跳过已完成的迁移。书签、分类和删除记录与同步版本在同一事务提交。

## [3.3.3] - 2026-12-16

- 首页和后台改善了手机布局、触屏操作、中文输入法、键盘导航、登录返回和加载失败重试。
- 批量操作只处理当前筛选结果。删除分类时保留下级内容的隐藏状态。整站还原失败会回滚。
- 浏览器扩展的同步预览不会创建目录。同步记录按站点和目录隔离，手动同步删除前需要确认。升级旧版本请先关闭自动同步并检查预览，详见[升级说明](docs/extension-install.md)。

## [3.3.0] - 2026-12-14

### 🔐 Security & Ops Hardening

- **SSRF 防护加固**：`/api/img` 与 `/api/embed-check` 阻断云元数据/链路本地地址（如 `169.254.169.254`、`100.100.100.200`、`metadata.google.internal`），未登录访客仅允许按需抓取/探测已收录工具的链接，避免公网实例被滥用为内网探测跳板。
- **管理员密码 bcrypt 哈希 + 登录限流 + 弱口令提醒**：新库及修改密码全面使用 `bcrypt` 存储，老库明文密码在首次成功登录后自动无感升级为 `bcrypt`；`/api/login` 新增按 IP 滑动窗口防爆破限流（5 分钟 10 次失败返回 `429`）；使用默认 `admin/admin` 时管理后台顶部展示修改提醒横幅。
- **健康检查 `/healthz` + 优雅停机**：新增 `GET /healthz` 校验数据库连通性并写入 `Dockerfile` `HEALTHCHECK`；`main.go` 监听 `SIGINT`/`SIGTERM`，平滑排空 HTTP 请求、等待后台图标抓取任务收敛并安全关闭数据库连接。
- **整站一键备份与还原**：新增 `GET /api/admin/backup` 与 `POST /api/admin/restore` 及后台设置页可视化入口，一键导出/还原站点设置、多级分类树、全部书签、搜索引擎与本地图标缓存（还原时保留管理员账号与 API Token）。

### ⚡ Performance & UX Enhancements

- **Spotlight 命令面板 (`⌘K`)**：按 `⌘K` / `Ctrl+K` 或点击搜索框快捷键唤起全局命令面板，支持键盘 `↑↓` / `Enter` 一键检索直达书签、切换 5 套主题、切换明暗/内外网/打开方式或跳转后台。
- **「最近常用」快捷置顶条**：自动统计本机高频访问书签并在默认首页顶部展示精简「最近常用」栏（支持随时一键清空）。
- **前端首屏分包与打包瘦身**：`vite.config.ts` 新增构建前自动清理过期 `public/assets` 与按 vendor/弹窗拆包（`ToolFormModal`/`EmbedViewerModal`/`CommandPalette` 懒加载），移除未使用的旧静态资源 `image.png`/`bg.webp`。
- **扩展真尺寸图标合规**：按 `16×16`、`32×32`、`48×48`、`128×128` 真实像素重裁 `apps/extension/public/icon/`，满足 Chrome Web Store / Edge Add-ons / Firefox AMO 上架规范。

## [3.2.0] - 2026-12-14

### ✨ Features

- **全架构 MIPS 平台原生单二进制支持 (#54)**：新增 `linux/mips`、`linux/mipsle`、`linux/mips64`、`linux/mips64le`（`GOMIPS=softfloat`）无 CGO 纯 Go 构建与 GoReleaser 发布产物；通过 Go build tags 自动在 MIPS 架构切换纯 Go SQLite 驱动（`ncruces/go-sqlite3`），非 MIPS 架构保持 `modernc.org/sqlite`，同时完整支持 MySQL / MariaDB，开箱适配 OpenWrt 等路由器环境。
- **全面焕新 v3 宣传截图与图文教程**：通过 Playwright 自动化脚本 `e2e/scripts/capture-showcase.ts` 采集高分（2x）PC / Pad / Phone 明暗预览、5 套主题拼图、现代化后台与真实 Chrome MV3 扩展截图，全面更新 `README.md` 与 `docs/extension-install.md` 并清理旧版截图。

## [3.1.1] - 2026-12-14

### 🐛 Bug Fixes

- **修复 Go `-race` 测试中后台异步抓取图标竞态**：使用 `iconTasksWG` 追踪异步图标任务并在测试清理前等待收敛，保证 GoReleaser / CI 全量竞态检查稳定通过。

## [3.1.0] - 2026-12-13

### 🐛 Bug Fixes

- **彻底修复直接进主页仍是旧版 UI、从后台返回主页才显示新版 UI 的缓存割裂问题**：
  - 新增自毁型 `public/service-worker.js`（与 `/sw.js` 别名），自动接管并注销老版本遗留的 CRA Workbox Service Worker、清空旧缓存并刷新页面。
  - Go 静态服务 `serve.go` 对 `/`、`index.html`、`service-worker.js` 及所有 SPA HTML 强制返回 `Cache-Control: no-cache, no-store, must-revalidate`；仅对带 hash 的 `/assets/*` 开启长缓存。
  - 统一前台与后台的主题加载优先级，以服务端站点设置为准，消除前后台切换时的样式差异。

### ✨ Features

- **主题系统升级（默认经典主题 Classic + 5 套主题自由切换）**：新增 **经典主题 (`classic`)** 并设为默认主题，还原 Van Nav 标志性的居中搜索框 + 顶部横向分类栏 + 轻盈浮动卡片布局（同时支持二级/多级子分类行展开与多标签）；支持在后台和首页自由切换 `classic` / `studio` / `editorial` / `glass` / `terminal`（覆盖顶部横栏与左侧目录树两种布局）。
- **跨浏览器插件安装与使用教程**：新增完整分浏览器教程文档 [docs/extension-install.md](docs/extension-install.md)，并在管理后台「书签导入与同步」页内置 Chrome/Edge/Arc、Firefox、Safari 交互式安装与一键配对引导。

## [3.0.0] - 2026-12-13

### 🚀 Architecture & Toolchain Modernization

- **Monorepo 与契约先行**：建立 `pnpm-workspace.yaml` + `mise.toml` + `AGENTS.md` + `CONTEXT.md`，抽离零依赖共享契约包 `packages/contracts`（类型、多级树算法、Netscape HTML 解析/导出、三方书签同步引擎、HTTP Client）。
- **语义化 Design System & 静态守卫**：彻底移除 Ant Design，基于 Tailwind v4 + Radix UI + `--vn-*` 语义 Token 重写前后台应用 (`apps/web` + `packages/ui`)；内置 4 套可移植设计语言预设（`studio` / `editorial` / `glass` / `terminal`），前后台统一明暗模式；新增 `scripts/guard.ts` 校验主题包契约、禁止硬编码色与跨包依赖。
- **跨浏览器扩展 (`apps/extension`)**：使用 WXT 一套代码构建 Chrome/Edge/Brave/Arc (MV3)、Firefox、Safari 扩展，内置一键 JSON 配对、Omnibox (`vn`) 检索、右键菜单、快捷键收藏与三方合并双向书签同步引擎（解决 ext `#2`, `#4`, `#6`, `#7`, `#8`）。
- **分层 E2E 与 CI**：新增独立 `e2e/` workspace，每 worker 独立临时 SQLite + 动态端口启动真实二进制，覆盖 Vitest API/MCP/Sync 黑盒测试、Playwright 前后台 UI、4 主题多端视觉检查、Chrome MV3 扩展实测，并配置完整 GitHub Actions PR CI。

### ✨ New Features (Open Issues Addressed)

- **多级嵌套分类 (#78 / ext#7)**：支持任意层级 `parentId` 树、防循环引用校验、删除父分类自动重挂子分类、级联隐藏。
- **多标签系统 (#88)**：每个工具支持多标签，首页支持标签快速筛选与拼音搜索联动。
- **Chrome/Firefox/Safari HTML 书签导入导出 (#25)**：支持前端本地解析预览与服务端批量导入/导出，自动保留多级文件夹结构与 URL 去重。
- **双向增量书签同步协议**：新增 `/api/admin/sync/{state,pull,push}`、单调 `revision`、删除 `tombstones` 与 4 种冲突策略（`newest_wins` / `server_wins` / `client_wins` / `merge`）。
- **自定义 Admin 路径 (#71)**：支持后台设置或 `--admin-path` / `VAN_NAV_ADMIN_PATH`，非默认路径时自动对 `/admin*` 返回 404 且不向未登录访客泄露路径。
- **自定义短链 (#30)**：支持 `/s/:slug` 302 跳转（含 `?mode=internal` 内网直达）。
- **iframe 页内嵌入 (#73)**：支持单工具 `openMode: iframe` 及首页快捷预览，后端 `/api/embed-check` 自动探测 `X-Frame-Options` / CSP 并提供友好降级打开。
- **PC 列数自定义、图标模式与 MySQL/MariaDB 支持 (#119)**：支持自定义桌面端 3–6 列或自动响应式、图标模式切换（服务端缓存 / 直链图源 / 无图标）、以及 `--db-driver mysql` / `VAN_NAV_DB_DRIVER=mysql` 多数据库驱动。
- **体验与历史痛点修复 (#68)**：支持**纯内网工具**（外网链接留空、仅填内网链接即可保存并正常检测/跳转）；后台新增**批量抓取/补全图标**（`POST /api/admin/refreshLogos`）并增强深路径与子域名图标探测；死链检测默认超时提升至 12s 并支持后台自定义超时（10s–60s）；新增**默认首页分类**、**主页宽度调节**（标准/宽屏/全宽）、**顶部新标签/当前页切换按钮**、添加工具弹窗**内联新建分类**，并修复底部内容被遮挡无法滚动的问题。
- **MCP Server v3.0**：升级至 10 个工具，新增 `import_bookmarks_html`、`get_sync_state`，全面支持 `parent_id`、`tags`、`short_code`、`open_mode`。

## [2.0.0] - 2026-12-13

### 🚀 Features

- **原生内置 MCP Server**：支持 Streamable HTTP（`/mcp`，复用 API Token 鉴权）与本地 `--mcp-stdio` 模式，提供 `list_tools`、`search_tools`、`add_tool`、`update_tool`、`delete_tool`、`list_catelogs`、`manage_catelog`、`check_dead_links` 8 个工具；后台 API Token 页新增一键复制的客户端配置指引。
- **外网 / 内网双地址**：工具支持配置可选 `internalUrl`，当存在内网地址时首页自动展示外网/内网模式切换按钮。
- **批量死链检测**：新增 `POST /api/admin/checkLinks` 与后台「检测死链」功能，展示状态码与延迟并支持一键选中所有异常链接清理。
- **图标体验全面升级**：支持剪贴板 `Ctrl+V` 粘贴与本地图片上传（转 Data URL）；图片加载失败或留空时展示彩色首字母兜底头像；支持后台配置自定义 `faviconFallback`（`{host}` 模板）。
- **首页快捷操作**：卡片悬停支持一键复制链接，登录状态下支持首页直接快捷编辑卡片。
- **隐私模式 & 外观增强**：新增 `privateMode`（未登录自动跳转登录页）、默认主题配置、`disableTimeBasedTheme`、隐藏主题切换按钮、系统暗色模式实时监听、搜索引擎卡片开关、顶部公告/底部版权与自定义 CSS 注入。
- **前端构建升级**：从已弃用的 CRA (`react-scripts`) 迁移至 **Vite 6**，打包速度提升 10x+，移除容易造成旧数据残留的 Workbox 缓存。

### 🐛 Bug Fixes

- 修复 `GetSetting()` 多余 SQL 参数导致隐藏管理后台/隐藏 Github/默认跳转方式等设置全部不生效的问题 (#118)。
- 修复后台「系统设置」「工具管理」「分类管理」中 `<Switch>` 缺少 `valuePropName="checked"` 导致开关回显和提交异常的问题 (#104, #118)。
- 修复升级旧数据库时 `nav_catelog_new already exists` 启动报错以及 `hide`/`sort` NULL 扫描失败问题 (#75, #104)。
- 修复 `/api/img` 按 URL 后缀猜 MIME 导致无后缀 SVG 或带 query 参数图片无法显示的问题，改为读取文件头内容嗅探 (#40)。
- 修复同步抓取图标且无 HTTP 超时配合 3s `WriteTimeout` 导致新增/编辑工具卡死超时的问题 (#55, #110, #122)。
- 修复升级 JWT 至 `golang-jwt/jwt/v5` 并持久化签名密钥到数据库，重启服务不再导致 API Token 失效；支持 `Authorization: Bearer <token>` 与 CORS 跨域 (#63)。
- 修复删除工具前未清理 `nav_img` 导致的图标垃圾残留；修复导入工具丢失排序、隐藏状态与内网地址的问题。
- 修复搜索快捷键拦截 `Ctrl+C`/`Cmd+C`、正则 `/g` 导致隔次按键失效、虚拟卡片 `catelogs` 拼写错误以及分类表格 ID 跳号问题 (#62, #64)。
- 修复 GoReleaser / Docker CI 过旧版本与 `::set-output` 弃用问题，修复 README 错别字 (#124)。

## [1.12.1] - 2025-01-17

### 🚀 Features

- 修正 embed 导致的图标显示不全 #40

### 🐛 Bug Fixes

- 调整后端 svg 显示 #40
- 处理在初始化后返回结果为 null 导致的无法显示后台登录卡片问题 #67

## [1.12.0] - 2024-12-21

### 🚀 Features

- 前台实现隐藏分类，后台实现隐藏编辑 #56

### 🐛 Bug Fixes

- 移除多余的 print

## [1.11.5] - 2024-12-21

### 🐛 Bug Fixes

- 管理入口消失，网站修改信息无效 #52 #53
- Allow dirty
- Build error
- Build error
- 网站修改信息无效 #52 #53

### 📚 Documentation

- Update
- Update
- Update

### ⚙️ Miscellaneous Tasks

- 优化流水线速度
- Build
- Update deps
- Build error

## [1.11.4] - 2024-12-14

### 🐛 Bug Fixes

- ApiToken 无法获取工具&api-token 页面不能刷新 #51

### 📚 Documentation

- Update

### ⚙️ Miscellaneous Tasks

- Cd

## [1.11.3] - 2024-12-14

### 🐛 Bug Fixes

- 后台添加工具后，表单信息没重置 #50

### 📚 Documentation

- Update

## [1.11.2] - 2024-12-14

### 🐛 Bug Fixes

- 重构后浏览器插件无法添加工具
- Skip 386
- 无法展示

### 📚 Documentation

- Update
- Update

### ⚙️ Miscellaneous Tasks

- Build error

## [1.11.1] - 2024-12-13

### 🐛 Bug Fixes

- 隐藏工具失效,改成后端判断 #49
- Sql error
- 轮换 jwt secret 后签发 api token 失效

### 📚 Documentation

- Add faq
- Update

## [1.11.0] - 2024-12-08

### 🚀 Features

- Jwt secret 轮换
- 默认 30 天过期
- 更新一份 api 文档(beta)
- 后台增加拖拽排序功能 #48

### 🐛 Bug Fixes

- 去掉后台分类管理冗余图片
- Use crypto/rand

### 📚 Documentation

- Update image
- 更新 api 文档'
- Update readme
- Changelog

## [1.10.0] - 2024-12-07

### 🐛 Bug Fixes

- Run errror
- Build error

### 📚 Documentation

- Update changelog
- Update image

### ⚙️ Miscellaneous Tasks

- Build failed
- Build error

## [1.9.3] - 2024-12-07

### 🚜 Refactor

- 重构后端，结构清晰便于维护
- 前端更新为 react19
- 前端整合成一个，ui 优化，路由懒加载

### 📚 Documentation

- 更新文档，增加了 api 文档(beta）
- Update changelog
- 更新截图

### ⚙️ Miscellaneous Tasks

- Update workflow
- Update workflow
- Remove files

## [1.9.2] - 2023-09-16

### 🐛 Bug Fixes

- 中文输入法回车触发提交 & 默认没有 icp 备案号

### ⚙️ Miscellaneous Tasks

- V1.9.2

## [1.9.1] - 2023-09-15

### 🐛 Bug Fixes

- 默认不展示 icp 证

## [1.9.0] - 2023-09-15

### 🚀 Features

- 优化搜索速度 & 允许输入空格
- 后台可设置默认跳转方式
- 支持启动时指定端口

### 💼 Other

- 添加底部 ICP 备案
- 底部 ICP 备案样式

### 📚 Documentation

- Update
- Update

### ⚙️ Miscellaneous Tasks

- Build
- V1.9.0

## [1.8.7] - 2023-07-04

### 🐛 Bug Fixes

- 前台 404 #12

### ⚙️ Miscellaneous Tasks

- V1.8.7

## [1.8.6] - 2023-07-04

### 🐛 Bug Fixes

- 前台 404 #12

### ⚙️ Miscellaneous Tasks

- V1.8.6

## [1.8.5] - 2023-07-04

### 🐛 Bug Fixes

- Build error

## [1.8.4] - 2023-07-04

### 🐛 Bug Fixes

- 前台一片空白 #12

## [1.8.3] - 2023-07-04

### ⚙️ Miscellaneous Tasks

- V1.8.3

## [1.8.2] - 2023-07-04

### 🐛 Bug Fixes

- Theme switch logic

### ⚙️ Miscellaneous Tasks

- V1.8.2

## [1.8.1] - 2023-06-28

### 🐛 Bug Fixes

- 老版本升级后报错
- 后台 setting 页面刷新后表单为空

### ⚙️ Miscellaneous Tasks

- V1.8.1

## [1.8.0] - 2023-06-27

### 🚀 Features

- 增加去掉 github 链接的后台配置项#7
- 支持隐藏条目，只有登录后才展示#2
- 搜索引擎集成 #10
- 增加快速选择快捷键
- 支持自定义跳转方式

### 🐛 Bug Fixes

- 修改文案
- 新建工具后再打开浮层会保留上次内容 #9
- 在非 /admin 刷新后台会 404 #9

### 📚 Documentation

- 更新文档
- 更新文档
- 更新一个交流群

### ⚙️ Miscellaneous Tasks

- 更新流水线，使用 ubuntu20.04
- 构建报错
- 构建报错

## [1.7.0] - 2023-04-27

### 🚀 Features

- 后台增加一个隐藏管理按钮的设置

### 🎨 Styling

- 固定侧边栏和顶栏

### ⚙️ Miscellaneous Tasks

- 准备发布新版本

## [1.6.0] - 2023-03-30

### 🚀 Features

- 数据库增加排序字段，并实现相应 CRU 接口
- 后台管理页面增加工具、分类排序字段编辑，工具页面增加"分类"查询条件
- 修改分类名称时，同步修改工具相关分类名称

### 🐛 Bug Fixes

- Mac 启动脚本还原
- 修复 排序 默认值无法提交问题，并增加 tip 提示
- 后台列表样式错位

### ⚙️ Miscellaneous Tasks

- 增加 windows 开发启动脚本
- V1.6.0

## [1.5.4] - 2023-02-20

### ⚙️ Miscellaneous Tasks

- V1.5.4

## [1.5.3] - 2023-02-20

### ⚙️ Miscellaneous Tasks

- 更新构建脚本 node version

## [1.5.2] - 2023-02-20

### ⚙️ Miscellaneous Tasks

- 更新构建脚本 node version

## [1.5.1] - 2023-02-20

### ⚙️ Miscellaneous Tasks

- 更新构建脚本

## [1.5.0] - 2023-02-20

### 🚀 Features

- 光标移动到内容上会有 tooltip
- 增加项目地址链接按钮

### 🐛 Bug Fixes

- 启动报错
- 后台增加修改工具 toast 不消失&后台升级 vite、react 版本

### 💼 Other

- 前台去掉无用的 console.log

### ⚙️ Miscellaneous Tasks

- 构建类型错误

## [1.4.2] - 2023-02-15

### 🐛 Bug Fixes

- Toast 失效

### ⚙️ Miscellaneous Tasks

- V1.4.2
- V1.4.2

## [1.4.1] - 2023-02-15

### 🚀 Features

- 更新工具异步获取图标 #3

### ⚙️ Miscellaneous Tasks

- V1.4.1

## [1.4.0] - 2023-02-15

### 🚀 Features

- 自动主题切换#1

### 🐛 Bug Fixes

- 空分类不展示

### ⚙️ Miscellaneous Tasks

- V1.4.0

## [1.3.2] - 2023-02-15

### ⚙️ Miscellaneous Tasks

- Webhook 消息错误
- V1.3.1
- V1.3.2

## [1.3.1] - 2023-02-15

### 🚀 Features

- 可修改 pwa 安装时的图标和描述

### ⚙️ Miscellaneous Tasks

- 更新集群部署
- V1.3.0

## [1.3.0] - 2023-02-14

### 🚀 Features

- 异步 logo 自动获取#3

## [1.2.2] - 2023-02-09

### 🚀 Features

- 可安装时使用后台设置的站点图标和名字

## [1.2.1] - 2022-11-17

### ⚙️ Miscellaneous Tasks

- Fix build error

## [1.2.0] - 2022-11-17

### 🚀 Features

- PWA

### 📚 Documentation

- 增加浏览器插件描述
- 更新 todo

## [1.1.10] - 2022-04-27

### 🚀 Features

- 创建修改工具增加 loading

## [1.1.9] - 2022-04-14

### 🚀 Features

- 初步增加图片缓存
- 增加 gzip 中间件
- Svg 格式增加默认图片

### 🐛 Bug Fixes

- Svg 缓存显示
- 存库图片不编码
- 没有抓取到图片不缓存空值到库
- 爬取图片缓存取消证书校验&增加请求头
- Url 编码保存，避免特殊字符
- 导入工具时会自动加载图片缓存

### 📚 Documentation

- 更新文档
- Update

## [1.1.8] - 2022-04-12

### 🐛 Bug Fixes

- Ci

## [1.1.7] - 2022-04-12

### 🐛 Bug Fixes

- Cui

## [1.1.6] - 2022-04-12

### 🐛 Bug Fixes

- Ci
- Ci

## [1.1.5] - 2022-04-12

### 🐛 Bug Fixes

- 调整 ci

## [1.1.4] - 2022-04-12

### 🐛 Bug Fixes

- 调整发版架构

## [1.1.3] - 2022-04-12

### 🚀 Features

- 二进制增加一些新架构

### 🐛 Bug Fixes

- 流水线增加通知 & 增加 demo 部署步骤

### 📚 Documentation

- 完善 README
- 更新文档
- 修改文档
- 更新文档

## [1.1.2] - 2022-04-11

### 🐛 Bug Fixes

- Ci

## [1.1.1] - 2022-04-11

### 🧪 Testing

- Ci

## [1.1.0] - 2022-04-11

### 🚀 Features

- 管理后台不记录缓存
- API Token 功能

### 🐛 Bug Fixes

- 去掉烦人的 notification 提示
- 移除 report 代码

### 📚 Documentation

- V1.1.0

## [1.0.20] - 2022-04-11

### 🚀 Features

- 导入数据时自动添加分类

## [1.0.19] - 2022-04-11

### 🐛 Bug Fixes

- 去掉烦人的 node-sass

### 💼 Other

- 删除无用脚本

## [1.0.18] - 2022-04-10

### 🐛 Bug Fixes

- Ci

## [1.0.17] - 2022-04-10

### 🐛 Bug Fixes

- Ci

## [1.0.16] - 2022-04-10

### 🐛 Bug Fixes

- Ci

## [1.0.15] - 2022-04-10

### 🐛 Bug Fixes

- Ci

## [1.0.14] - 2022-04-10

### 🧪 Testing

- Ci

## [1.0.13] - 2022-04-10

### 🐛 Bug Fixes

- Ci

## [1.0.12] - 2022-04-10

### 💼 Other

- Ci

## [1.0.11] - 2022-04-10

### 🐛 Bug Fixes

- 修复 CI

## [1.0.9] - 2022-04-10

### 🚀 Features

- 增加全自动化流水线'
- 全自动流水线测试

### 💼 Other

- 删除 public 文件夹

## [1.0.7] - 2022-04-08

### 🐛 Bug Fixes

- 可以搜索 url 了

## [1.0.6] - 2022-04-08

### 🐛 Bug Fixes

- Tag 的高度样式 & 增加 public

## [1.0.5] - 2022-04-08

### 🚀 Features

- 标签历史记录
- 搜索状态切换标签取消搜索状态 & 点击卡片后搜索状态取消
- 搜索后回车直接进入

### 🐛 Bug Fixes

- 暗色模式 tag 样式

## [1.0.4] - 2022-04-01

### 🐛 Bug Fixes

- 修复获取图标逻辑 & 增加批量重置图标功能

## [1.0.3] - 2022-04-01

### 🚀 Features

- 增加了自动获取 icon 的功能

## [1.0.2] - 2022-03-31

### 🐛 Bug Fixes

- 后台增加图标

## [1.0.1] - 2022-03-31

### 🐛 Bug Fixes

- 相对路径问题
- Build 脚本

## [1.0.0] - 2022-03-31

### 🐛 Bug Fixes

- 暗色模式卡片颜色调整 & 去除滤镜

### 💼 Other

- V1.0.0

## [0.6.5] - 2022-03-26

### 🚀 Features

- 增大下方空白区 & 搜索框绑定按键 & 增加管理后台默认应用 & 搜索可以支持拼音匹配并搜索描述文字

## [0.6.2] - 2022-03-25

### 🐛 Bug Fixes

- Body 禁止滚动 & tag 宽度过小

## [0.6.0] - 2022-03-25

### 🚀 Features

- 滚动后面留出空白
- 支持暗色模式

## [0.5.3] - 2022-03-25

### 🐛 Bug Fixes

- 修复整个页面可拖动

## [0.5.1] - 2022-03-25

### 🐛 Bug Fixes

- Iphone 搜索框缩放

## [0.5.0] - 2022-03-25

### 🚀 Features

- 基本完成

### 💼 Other

- 规范代码

## [0.4.0] - 2022-01-04

### 🚀 Features

- 增加导入导出功能

### 💼 Other

- README

## [0.3.3] - 2021-12-20

### 🚀 Features

- 增加总数概览

### 🐛 Bug Fixes

- 去除无用日志

## [0.3.2] - 2021-12-20

### 🐛 Bug Fixes

- 修改工具时没有默认值

<!-- generated by git-cliff -->
