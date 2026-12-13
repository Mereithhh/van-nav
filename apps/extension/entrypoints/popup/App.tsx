import { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Compass,
  ExternalLink,
  RefreshCw,
  Search,
  Settings,
} from 'lucide-react';
import pinyin from 'pinyin-match';
import {
  buildCatelogTree,
  flattenCatelogTree,
  type Catelog,
  type Tool,
} from '@van-nav/contracts';
import { Badge, Button, Field, Input, Select, cn } from '@van-nav/ui';
import {
  applyExtensionTheme,
  createClientFromConfig,
  getExtensionConfig,
  type ExtensionConfig,
} from '../../lib/storage.ts';

type PopupTab = 'save' | 'search' | 'sync';

export default function App() {
  const [tab, setTab] = useState<PopupTab>('save');
  const [cfg, setCfg] = useState<ExtensionConfig | null>(null);
  const [tools, setTools] = useState<Tool[]>([]);
  const [catelogs, setCatelogs] = useState<Catelog[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Save current tab form
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [logo, setLogo] = useState('');
  const [catelogId, setCatelogId] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [desc, setDesc] = useState('');
  const [saving, setSaving] = useState(false);

  // Search state
  const [query, setQuery] = useState('');

  // Sync state
  const [syncing, setSyncing] = useState(false);
  const [previewText, setPreviewText] = useState('');

  const flatCats = useMemo(() => flattenCatelogTree(buildCatelogTree(catelogs)), [catelogs]);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const loaded = await getExtensionConfig();
        setCfg(loaded);
        applyExtensionTheme(loaded.themeMode, loaded.themePreset);

        const activeTab = (await browser.tabs.query({ active: true, currentWindow: true }))[0];
        if (activeTab) {
          setName(activeTab.title || '');
          setUrl(activeTab.url || '');
          setLogo(activeTab.favIconUrl || '');
        }

        if (loaded.baseUrl && loaded.token) {
          const client = createClientFromConfig(loaded);
          const all = await client.getAdminAll();
          setTools(all.tools || []);
          setCatelogs(all.catelogs || []);
          const flat = flattenCatelogTree(buildCatelogTree(all.catelogs || []));
          if (flat[0]) setCatelogId(String(flat[0].id));
        }
      } catch (err) {
        setStatusMsg({ tone: 'err', text: (err as Error).message || '连接 Van Nav 失败' });
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tools.slice(0, 20);
    return tools
      .filter((t) => {
        const hay = `${t.name} ${t.url} ${t.desc} ${t.catelog} ${t.shortCode} ${(t.tags || []).join(' ')}`.toLowerCase();
        return hay.includes(q) || Boolean(pinyin.match(t.name.toLowerCase(), q));
      })
      .slice(0, 20);
  }, [tools, query]);

  const handleSaveBookmark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfg?.baseUrl || !cfg?.token) return;
    try {
      setSaving(true);
      setStatusMsg(null);
      const client = createClientFromConfig(cfg);
      const selectedCat = flatCats.find((c) => String(c.id) === catelogId);
      const tags = tagsRaw
        .split(/[,，\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      await client.addTool({
        name: name.trim(),
        url: url.trim(),
        logo: logo.trim(),
        catelogId: selectedCat ? selectedCat.id : null,
        catelog: selectedCat ? selectedCat.name : '快捷收藏',
        tags,
        shortCode: shortCode.trim(),
        desc: desc.trim(),
      });
      setStatusMsg({ tone: 'ok', text: '已成功保存到 Van Nav' });
      const all = await client.getAdminAll();
      setTools(all.tools || []);
    } catch (err) {
      setStatusMsg({ tone: 'err', text: (err as Error).message || '保存失败' });
    } finally {
      setSaving(false);
    }
  };

  const triggerSync = async (dryRun: boolean) => {
    try {
      setSyncing(true);
      setStatusMsg(null);
      const res = (await browser.runtime.sendMessage({
        type: dryRun ? 'SYNC_PREVIEW' : 'SYNC_NOW',
      })) as { ok: boolean; data?: { summaryText: string; revision: number }; error?: string };
      if (!res?.ok) throw new Error(res?.error || '同步失败');
      if (dryRun) {
        setPreviewText(res.data?.summaryText || '');
      } else {
        setPreviewText('');
        setStatusMsg({ tone: 'ok', text: `同步完成 (rev #${res.data?.revision})：${res.data?.summaryText}` });
        setCfg(await getExtensionConfig());
      }
    } catch (err) {
      setStatusMsg({ tone: 'err', text: (err as Error).message });
    } finally {
      setSyncing(false);
    }
  };

  const isConfigured = Boolean(cfg?.baseUrl && cfg?.token);

  return (
    <div className="p-3.5 space-y-3 bg-[var(--vn-bg)] text-[var(--vn-fg)] min-h-[460px] flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--vn-border)]">
        <div className="flex items-center gap-2">
          <div className="h-7 w-7 rounded-[var(--vn-radius-sm)] bg-[var(--vn-accent)] text-[var(--vn-accent-fg)] flex items-center justify-center">
            <Compass className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold leading-none">Van Nav</div>
            <div className="text-[10px] text-[var(--vn-fg-subtle)] mt-0.5">
              {isConfigured ? cfg!.baseUrl.replace(/^https?:\/\//, '') : '尚未配对服务'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {cfg?.baseUrl && (
            <Button
              size="icon"
              variant="ghost"
              title="打开 Van Nav 主页"
              onClick={() => browser.tabs.create({ url: cfg.baseUrl })}
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button
            size="icon"
            variant="ghost"
            title="扩展配对与同步设置"
            data-testid="ext-open-options"
            onClick={() => browser.runtime.openOptionsPage()}
          >
            <Settings className="h-3.5 w-3.5" />
          </Button>
        </div>
      </header>

      {!isConfigured && !loading ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 p-4 vn-surface">
          <p className="text-sm font-medium">首次使用请先配对你的 Van Nav</p>
          <p className="text-xs text-[var(--vn-fg-muted)] leading-relaxed">
            在 Van Nav 后台「书签导入与同步」页一键复制配对 JSON，粘贴即可完成连接，不再手动踩坑 BaseURL 与 Token。
          </p>
          <Button variant="primary" onClick={() => browser.runtime.openOptionsPage()}>
            <Settings className="h-4 w-4" />
            前往一键配对
          </Button>
        </div>
      ) : (
        <>
          {/* Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-[var(--vn-radius-sm)] bg-[var(--vn-bg-subtle)] text-xs">
            {(
              [
                ['save', '收藏当前页', BookmarkPlus],
                ['search', '快捷检索', Search],
                ['sync', '书签同步', RefreshCw],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                data-testid={`ext-tab-${key}`}
                onClick={() => setTab(key)}
                className={cn(
                  'flex items-center justify-center gap-1 py-1.5 rounded-[var(--vn-radius-sm)] transition-colors cursor-pointer',
                  tab === key
                    ? 'bg-[var(--vn-surface)] text-[var(--vn-accent)] font-medium shadow-[var(--vn-shadow-sm)]'
                    : 'text-[var(--vn-fg-muted)] hover:text-[var(--vn-fg)]',
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          {statusMsg && (
            <div
              className={cn(
                'px-3 py-2 rounded-[var(--vn-radius-sm)] text-xs',
                statusMsg.tone === 'ok'
                  ? 'bg-[var(--vn-success-soft)] text-[var(--vn-success)]'
                  : 'bg-[var(--vn-danger-soft)] text-[var(--vn-danger)]',
              )}
            >
              {statusMsg.text}
            </div>
          )}

          {/* Tab 1: Quick Save */}
          {tab === 'save' && (
            <form onSubmit={handleSaveBookmark} className="space-y-2.5 flex-1">
              <Field label="标题">
                <Input value={name} onChange={(e) => setName(e.target.value)} required />
              </Field>
              <Field label="网址">
                <Input value={url} onChange={(e) => setUrl(e.target.value)} required />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="多级分类">
                  <Select value={catelogId} onChange={(e) => setCatelogId(e.target.value)}>
                    <option value="">快捷收藏</option>
                    {flatCats.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {'— '.repeat(c.depth)}
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="自定义短链">
                  <Input
                    value={shortCode}
                    onChange={(e) => setShortCode(e.target.value)}
                    placeholder="可选 /s/slug"
                  />
                </Field>
              </div>
              <Field label="标签（逗号或空格分隔）">
                <Input
                  value={tagsRaw}
                  onChange={(e) => setTagsRaw(e.target.value)}
                  placeholder="例如：AI, 工具"
                />
              </Field>
              <Field label="描述">
                <Input
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  placeholder="可选备注"
                />
              </Field>
              <Button
                type="submit"
                variant="primary"
                loading={saving}
                data-testid="ext-save-submit"
                className="w-full"
              >
                <BookmarkPlus className="h-4 w-4" />
                保存到 Van Nav
              </Button>
            </form>
          )}

          {/* Tab 2: Quick Search */}
          {tab === 'search' && (
            <div className="space-y-2.5 flex-1 flex flex-col">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="输入名称、拼音首字母、标签或短链…"
                autoFocus
              />
              <div className="flex-1 max-h-[300px] overflow-y-auto divide-y divide-[var(--vn-border)]/60 vn-surface">
                {filteredTools.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => browser.tabs.create({ url: t.url })}
                    className="w-full px-3 py-2 text-left hover:bg-[var(--vn-bg-subtle)] cursor-pointer transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium truncate">{t.name}</span>
                      <Badge tone="neutral" className="text-[10px]">
                        {t.catelog || '未分类'}
                      </Badge>
                    </div>
                    <div className="text-[11px] text-[var(--vn-fg-subtle)] truncate">{t.url}</div>
                  </button>
                ))}
                {filteredTools.length === 0 && (
                  <div className="p-6 text-center text-xs text-[var(--vn-fg-muted)]">无匹配结果</div>
                )}
              </div>
            </div>
          )}

          {/* Tab 3: Bookmark Sync */}
          {tab === 'sync' && (
            <div className="space-y-3 flex-1">
              <div className="vn-surface p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--vn-fg-muted)]">同步文件夹</span>
                  <span className="font-medium vn-mono">{cfg?.syncRootFolderName || 'VanNav'}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--vn-fg-muted)]">同步模式</span>
                  <Badge tone="accent">{cfg?.syncDirection}</Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--vn-fg-muted)]">冲突策略</span>
                  <Badge tone="neutral">{cfg?.conflictPolicy}</Badge>
                </div>
                {cfg?.lastSyncAt && (
                  <div className="pt-1.5 border-t border-[var(--vn-border)] text-[11px] text-[var(--vn-fg-subtle)]">
                    上次同步：{new Date(cfg.lastSyncAt).toLocaleString()} (rev #{cfg.lastSyncRevision})
                    {cfg.lastSyncSummary && <div className="mt-0.5">{cfg.lastSyncSummary}</div>}
                  </div>
                )}
              </div>

              {previewText && (
                <div className="p-2.5 rounded-[var(--vn-radius-sm)] bg-[var(--vn-accent-soft)] text-[var(--vn-accent)] text-xs">
                  差异预览：{previewText}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  loading={syncing}
                  onClick={() => triggerSync(true)}
                >
                  预览变更
                </Button>
                <Button
                  variant="primary"
                  loading={syncing}
                  data-testid="ext-sync-now-btn"
                  onClick={() => triggerSync(false)}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  立即同步
                </Button>
              </div>
              <p className="text-[11px] text-[var(--vn-fg-subtle)]">
                提示：地址栏输入 <code className="vn-mono">vn 关键词</code> 可直达任意书签；快捷键{' '}
                <code className="vn-mono">Alt+Shift+V</code> 一键收藏当前页。
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
