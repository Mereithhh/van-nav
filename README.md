# Van Nav

一个轻量、简洁、单二进制开箱即用的个人导航站，支持拼音模糊搜索、外网/内网双地址切换、死链检测、图标自动抓取与本地上传、隐私模式，以及原生 **MCP Server**（AI Agent 直连）。配套[浏览器插件](https://github.com/Mereithhh/van-nav-extension)和 REST API。[在线体验](https://demo-tools.mereith.com)

## 预览

### PC

<img src="images/pc_preview.png" alt="PC" style="width: 100%;"/>

### PAD

<img src="images/pad_preview.png" alt="PAD" style="width: 100%;"/>

### PHONE

<img src="images/phone_preview.png" alt="PHONE" style="width: 100%;"/>

### 后台设置

<img src="images/login.jpg" alt="登录" style="width: 100%;"/>

<img src="images/admin.jpg" alt="后台设置" style="width: 100%;"/>

### 交流群

<img src="images/qqqun.jpg" alt="交流群" style="height: 200px;"/>

> QQ 交流群：873773083

## 使用技巧与快捷键

- 在首页直接敲击任意字母/数字/汉字，即可自动聚焦搜索框开始检索（支持拼音首字母、URL、内网地址、描述匹配）。
- 搜索结果按 `Enter` 直接打开第一个卡片；按 `Ctrl + 1~9`（macOS 为 `Cmd + 1~9`）直接打开对应编号卡片。
- 鼠标悬停卡片右上角可一键**复制链接**；已登录管理员还可在首页直接**快捷编辑**卡片。
- 当任意工具配置了「内网网址」时，首页顶部会出现 **外网 / 内网模式切换** 按钮，一键切换打开内网地址。
- 后台「工具管理」支持**一键批量检测死链**并快速选中异常链接批量清理，支持 `Ctrl+V` 粘贴或上传本地图片作为 Logo。

## MCP Server（AI Agent 原生接入）

Van Nav v2.0 原生内置 **MCP Server**（Model Context Protocol `2025-03-26`），同时支持远程 **Streamable HTTP** 与本地 **stdio** 两种接入方式，可让 Claude Code、Cursor、Antigravity 等 AI Agent 直接查询、增删改书签、管理分类或检测死链。

### 1. Streamable HTTP（推荐，远程直连）

1. 登录后台 → **API Token** → 新建一个 Token（例如 `claude-mcp`）。
2. 在 AI 客户端 MCP 配置中添加：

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

### 2. stdio 模式（本地直连 SQLite）

```json
{
  "mcpServers": {
    "van-nav": {
      "command": "/usr/local/bin/van-nav",
      "args": ["--mcp-stdio", "--db", "/path/to/data/nav.db"]
    }
  }
}
```

### 内置 MCP Tools（8 个）

| Tool | 说明 |
| --- | --- |
| `list_tools` | 列出所有工具，支持按分类、关键词、隐藏状态过滤 |
| `search_tools` | 按关键词检索名称、网址、内网地址、描述、分类 |
| `add_tool` | 新增工具（分类不存在时自动创建，留空 Logo 后台异步抓取） |
| `update_tool` | 按 ID 局部或完整更新工具（未传字段保持原值） |
| `delete_tool` | 按 ID 删除工具并清理对应缓存图标 |
| `list_catelogs` | 列出所有分类（含排序与隐藏状态） |
| `manage_catelog` | 新增 / 修改 / 删除分类 |
| `check_dead_links` | 并发检测全站或指定分类/ID 的链接可达性与延迟 |

## REST API

所有 `/api/admin/*` 接口均使用后台创建的 API Token 或登录 JWT，在请求头传入 `Authorization: Bearer <TOKEN>`（亦兼容直接传 `<TOKEN>`）：

| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/` | 获取首页工具、分类与站点设置（隐私模式未登录返回 `authRequired: true`） |
| `POST /api/login` | 登录获取 JWT（`{"name":"admin","password":"..."}`） |
| `GET /api/img?url=<encoded>` | 读取缓存图标（自动按内容嗅探 PNG/SVG/WEBP/ICO MIME） |
| `GET /api/admin/all` | 获取后台全量数据（工具、分类、Token、用户、设置） |
| `POST /api/admin/tool` | 新增工具（支持 `internalUrl`、`sort`、`hide`） |
| `PUT /api/admin/tool/:id` | 更新工具 |
| `DELETE /api/admin/tool/:id` | 删除工具 |
| `PUT /api/admin/tools/sort` | 批量更新工具排序 |
| `POST /api/admin/catelog` / `PUT` / `DELETE` | 分类增删改 |
| `PUT /api/admin/setting` | 更新站点设置 |
| `POST /api/admin/checkLinks` | 并发检测死链（`{"catelog":"...", "toolIds":[...], "timeoutSec":8}`） |
| `GET /api/admin/exportTools` / `POST /api/admin/importTools` | 导入导出 JSON |
| `POST /api/admin/apiToken` / `DELETE /api/admin/apiToken/:id` | 管理 API Token |

> 完整旧版参考：[API 文档](https://van-nav-api.mereith.dev)

## CHANGELOG

具体请看 [CHANGELOG.md](CHANGELOG.md)

## 安装方法

### Docker

```bash
docker run -d --name tools --restart always -p 6412:6412 -v /path/to/your/data:/app/data mereith/van-nav:latest
```

打开浏览器 [http://localhost:6412](http://localhost:6412) 即可访问。

- 默认端口 `6412`
- 默认账号密码 `admin` / `admin`，首次运行后请进入后台修改
- 数据库会自动创建在 `./data/nav.db`（支持 `-db <path>` 自定义路径）

### 可执行文件

下载 Release 中对应平台的二进制文件，直接运行即可：

```bash
./nav -port 6412 -addr 0.0.0.0 -db ./data/nav.db
```

- 启动时添加 `-port <port>` 可指定监听端口，`-addr <ip>` 指定绑定地址，`-db <path>` 指定 SQLite 数据库路径。
- 启动时添加 `-mcp-stdio` 可直接以 MCP stdio 模式运行。

### Nginx 反向代理

> 其中 `<yourhost>` 和 `<your-cert-path>` 替换成你自己的配置。

```nginx
server {
    listen 80;
    server_name <yourhost>;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name <yourhost>;

    ssl_certificate <your-cert-path>;
    ssl_certificate_key <your-key-path>;
    ssl_verify_client off;
    proxy_ssl_verify off;
    location / {
        proxy_pass http://127.0.0.1:6412;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_redirect off;
        proxy_set_header Upgrade $http_upgrade;
    }
}
```

### systemd 服务

1. 复制二进制文件到 `/usr/local/bin/nav`，并加上执行权限 `chmod +x /usr/local/bin/nav`
2. 新建 `/usr/lib/systemd/system/VanNav.service`：

```ini
[Unit]
Description=VanNav
Documentation=https://github.com/Mereithhh/van-nav
After=network.target
Wants=network.target

[Service]
WorkingDirectory=/usr/local/bin
ExecStart=/usr/local/bin/nav
Restart=on-abnormal
RestartSec=5s
KillMode=mixed

StandardOutput=null
StandardError=syslog

[Install]
WantedBy=multi-user.target
```

3. 启动并设为开机自启：

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now VanNav.service
```

## 浏览器插件

具体请看：[浏览器插件仓库](https://github.com/Mereithhh/van-nav-extension)

## FAQ

- 忘记密码了怎么办：[看这里](https://github.com/Mereithhh/van-nav/issues/36)

## 参与开发

后端采用 Go (Gin + pure-Go SQLite `modernc.org/sqlite`)，前端采用 Vite + React 18 + TypeScript + Ant Design 5 + Tailwind CSS。

```bash
# 运行全部后端与类型检查测试
make test

# 开发模式（分别启动 API 与 Vite 热更新）
make run-api
make run-ui

# 打包单二进制（前端构建 + go:embed）
make build
```

## 状态

- [x] 多平台构建流水线 & Docker 多架构镜像
- [x] 原生内置 MCP Server（Streamable HTTP `/mcp` + `--mcp-stdio`）
- [x] 定制化 Logo、标题、公告、页脚与自定义 CSS
- [x] 外网 / 内网双地址支持与首页一键切换
- [x] 批量死链检测与快捷清理
- [x] 导入导出功能（完整保留排序、隐藏、内网地址）
- [x] 暗色主题、系统主题实时监听与默认主题配置
- [x] 隐私模式（未登录自动跳转登录页）
- [x] 首页卡片悬停快捷复制链接与管理员快捷编辑
- [x] 图标自动异步抓取、内容 MIME 嗅探、本地上传/剪贴板粘贴与首字母兜底头像
- [x] 拼音模糊搜索、快捷键打开与搜索引擎开关
- [x] 浏览器插件与 REST API
- [ ] 国际化
