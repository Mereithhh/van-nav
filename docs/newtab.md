# 把 Van Nav 设为 Chrome 首页

## 新标签页

1. 从 [GitHub Releases](https://github.com/Mereithhh/van-nav/releases/latest) 下载 `van-nav-newtab-版本号-chrome.zip`，解压到固定目录。它可以和 [Chrome 商店的收藏同步扩展](https://chromewebstore.google.com/detail/miaeloiglifaghkgfnhhldljgdfoeffn)同时使用，两者各自保存配置。
2. 打开 `chrome://extensions/`，开启开发者模式，点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的目录。
3. 在普通窗口按 `Ctrl+T`（Mac 用 `⌘T`），按 Chrome 提示保留更改。填写 Van Nav 实例的 HTTPS 地址，点击「连接并保存」。本机调试可用 `http://localhost:端口`。
4. 公开站点可留空 API Token。私有站点需在「管理后台 → API Token / MCP」新建专用令牌。令牌拥有管理权限，使用后新标签页会显示隐藏书签。请勿在共享浏览器中配置令牌。

用 `/` 聚焦页面搜索，支持拼音、标题和标签。按上下键选择，回车打开，Esc 清空。页面搜索只匹配书签，地址栏仍由 Chrome 管理。点击右上角的后台按钮会打开站点，登录由网站单独处理，网址不会携带令牌。

修改地址时会自动清空令牌。点击右上角的设置按钮可切换站点或断开。停用或卸载新标签页扩展即可恢复原新标签页，收藏与同步扩展不受影响。无痕窗口不接管新标签页。

## 工具栏主页和启动页

- **主页按钮**。打开 `chrome://settings/appearance`，开启「显示主页按钮」，选择「新标签页」即可使用上面的扩展，或直接填写你的 Van Nav 网址。
- **启动 Chrome**。打开 `chrome://settings/onStartup`，选择「打开新标签页」或将网站地址添加到指定网页列表。
- 如果仅需主页按钮或启动页，可以直接使用自建站网址，无需安装扩展。

Chrome 要求可选的新标签页功能使用[独立扩展](https://developer.chrome.com/docs/webstore/troubleshooting#single-purpose)。自建域名由用户指定，扩展不会替用户改写主页、启动页或默认搜索引擎。详见[Chrome 设置规则](https://developer.chrome.com/docs/extensions/reference/manifest/chrome-settings-override)和[隐私说明](extension-privacy.md)。

开发时运行 `pnpm --filter @van-nav/extension build:newtab`，加载 `apps/extension/.output/newtab-chrome-mv3`。本地安装升级请用新版替换同一目录内容，在扩展管理页点击重新加载，再打开新标签页。
