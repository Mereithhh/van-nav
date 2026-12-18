# Van Nav 浏览器扩展安装与书签同步教程

Van Nav 官方配套扩展支持 **Chrome、Edge、Brave、Arc、Vivaldi、Firefox、Safari**，提供：
- 一键收藏当前网页 / 右键菜单收藏链接 / 快捷键 `Alt+Shift+V` 快速入库
- 地址栏 Omnibox 检索（输入 `vn ` + 关键词或拼音首字母直达书签）
- 跨浏览器多级文件夹 ↔ Van Nav 多级分类 **双向增量同步**（含冲突策略与变更预览）

---

## 从 Chrome 应用商店安装

Van Nav 官方收藏同步扩展已上架。点击后台的「安装 Chrome 扩展」，或直接打开 **[Chrome 应用商店里的 Van Nav](https://chromewebstore.google.com/detail/miaeloiglifaghkgfnhhldljgdfoeffn)**，选择「添加至 Chrome」。安装完成后，直接[配对自己的站点](#pairing)。每台设备需要单独配对，Chrome 会自动更新商店版。

远程站点请使用 HTTPS。已手动加载过收藏扩展的用户，请先停用旧副本，避免两份扩展同时同步。

如果要替换 Chrome 新标签页，请另装 [Van Nav 新标签页](newtab.md)。收藏与同步扩展不会改变 Chrome 的主页设置。

## 第一步：手动安装时下载扩展包

其他浏览器或需要手动安装的用户，请前往 [GitHub Releases 最新版本](https://github.com/Mereithhh/van-nav/releases/latest) 下载对应浏览器的压缩包并解压到本地**固定目录**（注意：解压后的文件夹不要删除，浏览器会直接从该目录加载）：

| 浏览器 | 下载文件 |
| --- | --- |
| Chrome / Edge / Brave / Arc / Vivaldi | `van-navextension-<版本>-chrome.zip` |
| Firefox | `van-navextension-<版本>-firefox.zip` |
| Safari（macOS） | 克隆仓库源码后运行封装脚本（见下方 Safari 章节） |

> 如果想自行从源码编译：`pnpm install && pnpm build:ext`，产物在 `apps/extension/.output/`。

---

## 第二步：按浏览器安装

### 1. Chrome / Brave / Arc / Vivaldi

从 Chrome 扩展 3.3.1 起，远程实例必须使用 HTTPS，只有本机的 localhost、127.0.0.1 和 [::1] 可使用 HTTP。请填写最终服务地址，确保反向代理允许 Van Nav API 的跨域请求并保留授权头。每台设备需单独配对。详见[扩展隐私政策](extension-privacy.md)。

1. 将下载的 `van-navextension-*-chrome.zip` 解压到一个长期保留的文件夹（例如 `~/Applications/van-nav-ext-chrome/`）。
2. 在浏览器地址栏打开 `chrome://extensions/`（Brave 为 `brave://extensions/`，Arc 为 `arc://extensions/`）。
3. 打开页面右上角的 **「开发者模式」** 开关。
4. 点击左上角 **「加载已解压的扩展程序」**，选择刚刚解压出的文件夹（里面包含 `manifest.json`）。
5. 点击地址栏右侧的拼图图标，将 **Van Nav** 固定（Pin）到工具栏即可。

### 2. Microsoft Edge

1. 解压 `van-navextension-*-chrome.zip` 到固定目录。
2. 地址栏输入 `edge://extensions/` 打开扩展管理页。
3. 开启左侧的 **「开发人员模式」** 开关。
4. 点击 **「加载解压缩的扩展」**，选择解压后的目录。

### 3. Firefox

1. 解压 `van-navextension-*-firefox.zip` 到本地目录。
2. 地址栏打开 `about:debugging#/runtime/this-firefox`。
3. 点击 **「临时载入附加组件…」**，选中解压目录里的 `manifest.json`。
4. 如需在 Firefox Developer Edition / Nightly 长期免签名保留：在 `about:config` 中将 `xpinstall.signatures.required` 设为 `false`，然后把 `.zip` 改后缀为 `.xpi` 拖入 `about:addons` 即可。

### 4. Safari（macOS）

Safari 扩展需通过 Xcode 封装为原生 App 容器：

1. 在装有 Xcode 的 Mac 上克隆仓库并运行：
   ```bash
   pnpm install
   ./apps/extension/scripts/package-safari.sh
   ```
2. 用 Xcode 打开生成的 `apps/extension/.output/safari-xcode/` 工程，按 `Cmd + R` 运行一次。
3. 打开 Safari → **设置 → 扩展**，勾选启用 **Van Nav** 并允许访问网站权限。

---

<a id="pairing"></a>

## 第三步：配对自己的 Van Nav

配对信息包含管理令牌，请只粘贴到自己设备的扩展设置中。

1. 登录你的 Van Nav 网页管理后台 → 进入 **「API Token / MCP」**，创建一个 Token（例如命名 `browser-ext`）。
2. 进入后台 **「书签导入与同步」**，点击 **「一键复制扩展配对 JSON」**。
3. 点击浏览器工具栏上的 Van Nav 图标。3.5.1 起，首次连接可直接在弹窗粘贴配对 JSON，核对站点后点击「配对并测试连接」。
4. 如需手动配置或更换站点，点击齿轮或「打开配对设置」。在「一键配对」中粘贴 JSON，点击「解析填入」，核对服务地址后点击「保存并测试连接」。更换站点后请重新确认同步设置。
5. 看到配对或连接成功提示后，即可收藏和搜索书签。自动同步需另行开启。

**Chrome 商店旧版打开了扩展管理页，找不到输入框？** 在已安装扩展的 Chrome 中打开新标签页，复制下面的地址到地址栏并回车，然后按第 4 步操作。地址栏中只填这个地址，不要附加令牌。手动加载的扩展 ID 不同，请使用自己的扩展 ID。

```text
chrome-extension://miaeloiglifaghkgfnhhldljgdfoeffn/options.html
```

![管理后台书签导入与一键配对页](../images/admin-bookmarks.png)

![扩展设置页与连接测试成功](../images/extension-options.png)

---

## 第四步：开启跨浏览器书签双向同步

1. 在扩展设置页打开 **「自动同步」** 开关。
2. 推荐配置：
   - **同步方向**：`双向增量同步`（也可选 `仅推送` 或 `仅拉取`）
   - **冲突解决策略**：`最新修改优先`（也可选 `服务端优先` / `当前浏览器优先` / `合并标签`）
   - **同步目录名**：默认 `VanNav`（会在浏览器书签栏自动创建独立文件夹，不干扰你原有的其他书签）
   - **定时同步间隔**：默认 `15` 分钟（此外书签变动后也会自动防抖触发同步）
3. 点击「保存并测试连接」保存配置。首次同步建议先关闭自动同步，点击弹窗中的 **「书签同步 → 预览变更」**，确认推送/拉取数量无误后再点 **「立即同步」**。

---

## 高频效率技巧

- **地址栏直达（Omnibox）**：在浏览器地址栏输入 `vn` + 空格 + 关键词（支持名称、标签、短链、网址），回车直接打开对应网站。
- **快捷键一键收藏**：任意网页按 `Alt + Shift + V`，瞬间将当前页面保存到「快捷收藏」分类（扩展图标亮起 `✓`）。
- **右键菜单**：在页面空白处或任意超链接上右键 → **「保存当前网页/此链接到 Van Nav」**。

<p align="center">
  <img src="../images/extension-popup.png" alt="Van Nav 扩展一键收藏弹窗" width="340" />
</p>

---

## 常见问题排查

- **升级新版本扩展会丢失配置吗？** 覆盖原目录并在 `chrome://extensions/` 点击刷新可以保留配对信息。3.3.3 起，升级旧版、更换服务器或更换同步根目录时会重新匹配书签。请先关闭自动同步，预览并检查改名或移动过的条目，避免重复。手动同步涉及删除时会再次确认，自动同步仍按已选策略运行。
- **内网 HTTP 地址或自签名 HTTPS 连不上？** Chrome 扩展 3.3.1 起请为内网实例配置浏览器信任的 HTTPS 证书，或在同一设备上使用本机回环地址。
- **遇到 401 提示？** 检查后台对应 API Token 是否被删除或吊销，重新创建并粘贴配对 JSON 即可。
