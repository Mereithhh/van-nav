import { useState } from 'react';
import {
  BookOpen,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  Keyboard,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { parseNetscapeBookmarksHtml, type ParsedBookmarkItem } from '@van-nav/contracts';
import { Badge, Button, Field, Input, Switch, cn } from '@van-nav/ui';
import { api } from '../../../lib/api.ts';
import { useToast } from '../../../lib/toast.tsx';
import { useAdminData } from '../AdminLayout.tsx';

type BrowserGuideTab = 'chromium' | 'firefox' | 'safari';

const CHROME_STORE_URL = 'https://chromewebstore.google.com/detail/miaeloiglifaghkgfnhhldljgdfoeffn';
const RELEASE_LATEST_URL = 'https://github.com/Mereithhh/van-nav/releases/latest';

export function BookmarksSyncTab() {
  const { data, refresh } = useAdminData();
  const toast = useToast();

  const [guideBrowser, setGuideBrowser] = useState<BrowserGuideTab>('chromium');
  const [rawHtml, setRawHtml] = useState('');
  const [preview, setPreview] = useState<ParsedBookmarkItem[]>([]);
  const [rootCatelog, setRootCatelog] = useState('');
  const [dedupeByUrl, setDedupeByUrl] = useState(true);
  const [hideImported, setHideImported] = useState(false);
  const [importing, setImporting] = useState(false);

  const handleFile = async (file: File) => {
    const text = await file.text();
    setRawHtml(text);
    const items = parseNetscapeBookmarksHtml(text);
    setPreview(items);
    if (items.length === 0) {
      toast.error('未解析到有效的 HTTP/HTTPS 书签');
    } else {
      toast.success(`已解析 ${items.length} 条浏览器书签，可预览后一键导入`);
    }
  };

  const handleImport = async () => {
    if (!rawHtml.trim()) return;
    try {
      setImporting(true);
      const res = await api.importBookmarksHtml({
        html: rawHtml,
        rootCatelog: rootCatelog.trim(),
        dedupeByUrl,
        hideImported,
      });
      toast.success(
        `导入完成：新增 ${res.importedTools} 条书签、${res.createdCatelogs} 个分类（跳过重复 ${res.skippedDuplicates} 条）`,
      );
      setRawHtml('');
      setPreview([]);
      await refresh();
    } catch (err) {
      toast.error((err as Error).message || '导入失败');
    } finally {
      setImporting(false);
    }
  };

  const handleExportHtml = async () => {
    try {
      const html = await api.exportBookmarksHtml();
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'van-nav-bookmarks.html';
      a.click();
      URL.revokeObjectURL(url);
      toast.success('已导出标准 Netscape HTML 书签文件');
    } catch (err) {
      toast.error((err as Error).message || '导出失败');
    }
  };

  const copyPairingConfig = async () => {
    const firstToken = data?.tokens?.[0]?.value;
    if (!firstToken) {
      toast.info('请先在「API Token / MCP」页创建一个 API Token，再回来一键复制配对配置');
      return;
    }
    const pairing = JSON.stringify(
      {
        baseUrl: window.location.origin,
        token: firstToken,
      },
      null,
      2,
    );
    try {
      await navigator.clipboard.writeText(pairing);
      toast.success('已复制浏览器扩展配对配置，直接粘贴到 Van Nav 扩展设置即可');
    } catch (err) {
      toast.error('复制失败，请检查剪贴板权限');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="vn-display text-lg font-semibold">浏览器书签导入、导出与双向同步</h2>
        <p className="text-xs text-[var(--vn-fg-muted)]">
          完整兼容 Chrome / Edge / Brave / Arc / Firefox / Safari 导出的 Netscape HTML 书签格式，并支持跨浏览器扩展实时双向增量同步
        </p>
      </div>

      {/* Sync status + Interactive Extension Install Guide */}
      <div className="vn-surface p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <RefreshCw className="h-4 w-4 text-[var(--vn-accent)]" />
              <h3 className="text-sm font-semibold">跨浏览器扩展安装教程与双向同步</h3>
              <Badge tone="accent">Revision #{data?.syncState?.revision ?? 1}</Badge>
            </div>
            <p className="text-xs text-[var(--vn-fg-muted)]">
              当前服务端维护 {data?.syncState?.catelogCount ?? 0} 个分类节点、
              {data?.syncState?.toolCount ?? 0} 条书签；扩展端支持三方合并与冲突策略。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={RELEASE_LATEST_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-[var(--vn-radius-sm)] border border-[var(--vn-border)] bg-[var(--vn-surface)] hover:bg-[var(--vn-surface-hover)]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              下载扩展 ZIP
            </a>
            <Button variant="primary" size="sm" onClick={copyPairingConfig}>
              <Copy className="h-3.5 w-3.5" />
              一键复制扩展配对 JSON
            </Button>
          </div>
        </div>

        {/* Interactive Browser Install Steps */}
        <div className="rounded-[var(--vn-radius-md)] border border-[var(--vn-border)] bg-[var(--vn-bg-subtle)]/60 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--vn-fg)]">
              <BookOpen className="h-3.5 w-3.5 text-[var(--vn-accent)]" />
              分浏览器安装步骤
            </div>
            <div className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-[var(--vn-radius-sm)] bg-[var(--vn-surface)] border border-[var(--vn-border)] text-xs">
              {(
                [
                  ['chromium', 'Chrome / Edge / Brave / Arc'],
                  ['firefox', 'Firefox'],
                  ['safari', 'Safari (macOS)'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  data-testid={`ext-guide-tab-${key}`}
                  onClick={() => setGuideBrowser(key)}
                  className={cn(
                    'px-2.5 py-1 rounded-[var(--vn-radius-sm)] transition-colors cursor-pointer',
                    guideBrowser === key
                      ? 'bg-[var(--vn-accent)] text-[var(--vn-accent-fg)] font-medium'
                      : 'text-[var(--vn-fg-muted)] hover:text-[var(--vn-fg)]',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {guideBrowser === 'chromium' && (
            <ol className="list-decimal list-inside space-y-1.5 text-xs text-[var(--vn-fg-muted)] leading-relaxed">
              <li>
                <a href={CHROME_STORE_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 text-[var(--vn-accent)]">
                  从 Chrome 应用商店安装 Van Nav
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                ，点击「添加至 Chrome」即可。
                <details className="mt-1">
                  <summary className="cursor-pointer w-fit">手动安装 ZIP（Chrome / Edge / Brave / Arc）</summary>
                  <p className="mt-1">
                    下载 <code className="vn-mono text-[var(--vn-fg)]">van-navextension-*-chrome.zip</code> 并解压到固定目录。
                    打开浏览器的扩展管理页，开启「开发者模式」，点击「加载已解压的扩展程序」并选中该目录。
                    已安装商店版的设备无需重复加载。
                  </p>
                </details>
              </li>
              <li>
                点击上方「一键复制扩展配对 JSON」，打开插件设置页粘贴解析并点击「保存并测试连接」。自动同步需另行开启。
              </li>
              <li>
                要把导航设为 Chrome 主页，请另装 <a href="https://github.com/Mereithhh/van-nav/blob/master/docs/newtab.md" className="underline text-[var(--vn-accent)]" target="_blank" rel="noreferrer">Van Nav 新标签页</a>，填写站点地址即可。
              </li>
            </ol>
          )}

          {guideBrowser === 'firefox' && (
            <ol className="list-decimal list-inside space-y-1.5 text-xs text-[var(--vn-fg-muted)] leading-relaxed">
              <li>
                前往 GitHub Releases 下载 <code className="vn-mono text-[var(--vn-fg)]">van-navextension-*-firefox.zip</code> 并解压。
              </li>
              <li>
                地址栏打开 <code className="vn-mono text-[var(--vn-fg)]">about:debugging#/runtime/this-firefox</code>，点击 <strong>「临时载入附加组件…」</strong> 并选择目录中的 <code className="vn-mono text-[var(--vn-fg)]">manifest.json</code>。
              </li>
              <li>
                若使用 Firefox Developer / Nightly 希望长期保留：在 <code className="vn-mono text-[var(--vn-fg)]">about:config</code> 将 <code className="vn-mono text-[var(--vn-fg)]">xpinstall.signatures.required</code> 设为 <code className="vn-mono text-[var(--vn-fg)]">false</code>，将压缩包改名为 <code className="vn-mono text-[var(--vn-fg)]">.xpi</code> 拖入 <code className="vn-mono text-[var(--vn-fg)]">about:addons</code>。
              </li>
              <li>
                打开扩展设置，粘贴上方一键复制的配对 JSON 并保存测试即可开始同步。
              </li>
            </ol>
          )}

          {guideBrowser === 'safari' && (
            <ol className="list-decimal list-inside space-y-1.5 text-xs text-[var(--vn-fg-muted)] leading-relaxed">
              <li>
                在装有 Xcode 的 macOS 上克隆 <code className="vn-mono text-[var(--vn-fg)]">van-nav</code> 仓库并执行 <code className="vn-mono text-[var(--vn-fg)]">pnpm install && ./apps/extension/scripts/package-safari.sh</code>。
              </li>
              <li>
                使用 Xcode 打开生成的 <code className="vn-mono text-[var(--vn-fg)]">apps/extension/.output/safari-xcode/</code> 工程，按 <code className="vn-mono text-[var(--vn-fg)]">Cmd + R</code> 运行一次。
              </li>
              <li>
                打开 Safari → <strong>设置 → 扩展</strong>，勾选启用 Van Nav 并授予网站访问权限。
              </li>
              <li>
                进入扩展设置页粘贴配对 JSON 完成连接与书签同步配置。
              </li>
            </ol>
          )}

          <div className="pt-2 border-t border-[var(--vn-border)] flex flex-wrap items-center gap-4 text-[11px] text-[var(--vn-fg-subtle)]">
            <span className="inline-flex items-center gap-1">
              <Keyboard className="h-3.5 w-3.5 text-[var(--vn-accent)]" />
              地址栏输入 <code className="vn-mono text-[var(--vn-fg)]">vn 关键词</code> 直达书签
            </span>
            <span>
              快捷键 <code className="vn-mono text-[var(--vn-fg)]">Alt+Shift+V</code> 一键收藏当前页
            </span>
            <span>书签同步默认映射在书签栏 <code className="vn-mono text-[var(--vn-fg)]">VanNav</code> 独立目录，不干扰原有书签</span>
          </div>
        </div>
      </div>

      {/* HTML Bookmark Import / Export */}
      <div className="vn-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">HTML 书签文件导入 / 导出</h3>
            <p className="text-xs text-[var(--vn-fg-muted)]">
              自动保留浏览器嵌套文件夹层级（自动剥离「书签栏 / Bookmarks Bar」外壳），支持 URL 去重
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={handleExportHtml}>
            <Download className="h-3.5 w-3.5" />
            导出为浏览器 HTML 书签
          </Button>
        </div>

        <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-[var(--vn-border-strong)] rounded-[var(--vn-radius-md)] p-6 text-center hover:border-[var(--vn-accent)] hover:bg-[var(--vn-accent-soft)]/30 transition-colors cursor-pointer">
          <FileUp className="h-6 w-6 text-[var(--vn-accent)]" />
          <div className="text-sm font-medium text-[var(--vn-fg)]">
            选择 Chrome / Edge / Firefox / Safari 导出的 bookmarks.html
          </div>
          <div className="text-xs text-[var(--vn-fg-subtle)]">
            文件先在浏览器本地解析预览，确认后再写入 Van Nav
          </div>
          <input
            type="file"
            accept=".html,.htm,text/html"
            data-testid="bookmark-html-input"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) handleFile(f);
            }}
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="统一放入父分类（可选）" hint="例如：Chrome 导入">
            <Input
              value={rootCatelog}
              onChange={(e) => setRootCatelog(e.target.value)}
              placeholder="留空则直接映射到顶级分类"
            />
          </Field>
          <div className="flex items-center justify-between p-3 rounded-[var(--vn-radius-sm)] bg-[var(--vn-bg-subtle)]">
            <span className="text-xs font-medium">按 URL 自动去重</span>
            <Switch checked={dedupeByUrl} onCheckedChange={setDedupeByUrl} />
          </div>
          <div className="flex items-center justify-between p-3 rounded-[var(--vn-radius-sm)] bg-[var(--vn-bg-subtle)]">
            <span className="text-xs font-medium">导入项默认隐藏</span>
            <Switch checked={hideImported} onCheckedChange={setHideImported} />
          </div>
        </div>

        {preview.length > 0 && (
          <div className="space-y-3 pt-2 border-t border-[var(--vn-border)]">
            <div className="flex items-center justify-between">
              <div className="text-xs font-medium text-[var(--vn-fg)]">
                待导入预览（共 {preview.length} 条，展示前 10 条）
              </div>
              <Button
                variant="primary"
                size="sm"
                loading={importing}
                data-testid="confirm-import-html-btn"
                onClick={handleImport}
              >
                <Sparkles className="h-3.5 w-3.5" />
                确认导入 {preview.length} 条书签
              </Button>
            </div>
            <div className="max-h-56 overflow-y-auto rounded-[var(--vn-radius-sm)] border border-[var(--vn-border)] divide-y divide-[var(--vn-border)]/60 text-xs">
              {preview.slice(0, 10).map((item, i) => (
                <div key={`${item.url}-${i}`} className="px-3 py-2 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--vn-fg)] truncate">{item.name}</div>
                    <div className="text-[var(--vn-fg-subtle)] truncate">{item.url}</div>
                  </div>
                  <Badge tone="neutral" className="shrink-0">
                    {item.folderPath.join(' / ') || '书签导入'}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
