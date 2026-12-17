import { connectAndSave, pairingMessage, parsePairing } from '../../lib/pairing.ts';
import { adminURL } from '../../lib/adminURL.ts';
import { ExtensionUpdate } from '../../lib/ExtensionUpdate.tsx';
import { manualSync } from '../../lib/manualSync.ts';
import { useEffect, useMemo, useState } from 'react';
import {
  PanelsTopLeft,
  BookmarkPlus,
  CheckCircle2,
  FolderSync,
  ChevronRight,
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
  type ReconcilePlan,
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
  const [admin, setAdmin] = useState('');
  const [pairingJson, setPairingJson] = useState('');
  const [pairing, setPairing] = useState(false);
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
  const [preview, setPreview] = useState<ReconcilePlan['summary']>();
  const [selected, setSelected] = useState(0);
  const [savedUrl, setSavedUrl] = useState('');
  const duplicate = tools.find((tool) => tool.url === url.trim());
  const alreadySaved = Boolean(url.trim() && (savedUrl === url.trim() || duplicate));

  const flatCats = useMemo(() => flattenCatelogTree(buildCatelogTree(catelogs)), [catelogs]);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const loaded = await getExtensionConfig();
        setCfg(loaded);
        applyExtensionTheme(loaded.themeMode, loaded.themePreset);

        const activeTab = (await browser.tabs.query({ active: true, currentWindow: true }))[0];
        if (activeTab?.url && /^https?:\/\//i.test(activeTab.url)) {
          setName(activeTab.title || '');
          setUrl(activeTab.url || '');
          setLogo(activeTab.favIconUrl || '');
        }

        if (loaded.baseUrl && loaded.token) {
          const client = createClientFromConfig(loaded);
          const all = await client.getAdminAll();
          setAdmin(adminURL(loaded.baseUrl, all.setting.adminPath));
          setTools(all.tools || []);
          setCatelogs(all.catelogs || []);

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
        const hay = `${t.name} ${t.url} ${t.internalUrl || ''} ${t.desc} ${t.catelog} ${t.shortCode} ${(t.tags || []).join(' ')}`.toLowerCase();
        return hay.includes(q) || Boolean(pinyin.match(t.name.toLowerCase(), q));
      })
      .slice(0, 20);
  }, [tools, query]);

  const openResult = async (tool: Tool) => {
    try {
      await browser.tabs.create({ url: tool.url || tool.internalUrl });
    } catch {
      setStatusMsg({ tone: 'err', text: '无法打开此书签，请检查网址' });
    }
  };

  const handleSaveBookmark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfg?.baseUrl || !cfg?.token || alreadySaved || saving) return;
    if (!/^https?:\/\//i.test(url.trim()) || !name.trim()) {
      setStatusMsg({ tone: 'err', text: '请填写标题和以 http 或 https 开头的网址' });
      return;
    }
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
      setSavedUrl(url.trim());
      setStatusMsg({ tone: 'ok', text: '已保存到「' + (selectedCat?.name || '快捷收藏') + '」' });
      const all = await client.getAdminAll().catch(() => null);
      if (all) setTools(all.tools || []);
    } catch (err) {
      setStatusMsg({ tone: 'err', text: (err as Error).message || '保存失败' });
    } finally {
      setSaving(false);
    }
  };

  const triggerSync = async (dryRun: boolean) => {
    try {
      setSyncing(true);
      setPreview(undefined);
      setStatusMsg(null);
      const result = await manualSync(dryRun);
      if (!result) return;
      if (dryRun) {
        setPreview(result.plan.summary);
      } else {
        setStatusMsg({ tone: 'ok', text: `同步完成 (rev #${result.revision})：${result.summaryText}` });
        setCfg(await getExtensionConfig());
        if (cfg) {
          const all = await createClientFromConfig(cfg).getAdminAll().catch(() => null);
          if (all) {
            setTools(all.tools || []);
            setCatelogs(all.catelogs || []);
          }
        }
      }
    } catch (err) {
      setStatusMsg({ tone: 'err', text: (err as Error).message });
    } finally {
      setSyncing(false);
    }
  };

  const openSettings = async () => {
    try {
      await browser.runtime.openOptionsPage();
    } catch {
      try {
        await browser.tabs.create({ url: browser.runtime.getURL('/options.html') });
      } catch {
        setStatusMsg({ tone: 'err', text: '无法打开设置，请右键点击扩展图标，选择「选项」。' });
      }
    }
  };

  const pairingOrigin = useMemo(() => {
    if (!pairingJson.trim()) return '';
    try {
      return new URL(parsePairing(pairingJson).baseUrl).origin;
    } catch {
      return '';
    }
  }, [pairingJson]);

  const pair = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!cfg || pairing) return;
    setPairing(true);
    setStatusMsg(null);
    try {
      const credentials = parsePairing(pairingJson);
      const { saved, all } = await connectAndSave({ ...cfg, ...credentials, syncEnabled: false });
      setPairingJson('');
      setCfg(saved);
      setAdmin(adminURL(saved.baseUrl, all.setting.adminPath));
      setTools(all.tools);
      setCatelogs(all.catelogs);
      setStatusMsg({ tone: 'ok', text: '配对成功，已连接 ' + (all.setting.title || saved.baseUrl) });
    } catch (err) {
      setStatusMsg({ tone: 'err', text: pairingMessage(err) });
    } finally {
      setPairing(false);
    }
  };

  const isConfigured = Boolean(cfg?.baseUrl && cfg?.token);

  return (
    <div className="p-4 space-y-4 bg-[var(--vn-bg)] text-[var(--vn-fg)] flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--vn-border)]">
        <div className="flex min-w-0 items-center gap-2">
          <div className="h-8 w-8 shrink-0 rounded-[var(--vn-radius-sm)] bg-[var(--vn-accent)] text-[var(--vn-accent-fg)] flex items-center justify-center">
            <Compass className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-semibold leading-none">Van Nav</div>
            <div className="text-xs truncate text-[var(--vn-fg-muted)] mt-1">
              {isConfigured ? cfg!.baseUrl.replace(/^https?:\/\//, '') : '尚未配对服务'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {admin && (
            <Button size="sm" variant="outline" title="进入管理后台" data-testid="ext-open-admin"
              onClick={() => browser.tabs.create({ url: admin })}>
              <PanelsTopLeft className="size-3.5" />后台
            </Button>
          )}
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
            aria-label="扩展配对与同步设置"
            disabled={pairing}
            data-testid="ext-open-options"
            onClick={openSettings}
          >
            <Settings className="h-3.5 w-3.5" />
          </Button>
        </div>
      </header>
      <ExtensionUpdate compact busy={saving || syncing || pairing} />

      {loading ? (
        <p role="status" className="py-8 text-center text-sm">正在载入书签…</p>
      ) : !isConfigured ? (
        <form onSubmit={pair} className="space-y-3 p-4 vn-surface">
          <h1 className="text-sm font-semibold">连接你的 Van Nav</h1>
          <p className="text-xs text-[var(--vn-fg-muted)] leading-relaxed">
            在后台「书签导入与同步」复制配对 JSON，粘贴到下方。配对后可收藏网页，自动同步默认关闭。
          </p>
          <Input
            type="password"
            autoComplete="off"
            aria-label="扩展配对 JSON"
            placeholder="在这里粘贴配对 JSON"
            value={pairingJson}
            disabled={pairing}
            onChange={(e) => { setPairingJson(e.target.value); setStatusMsg(null); }}
          />
          {pairingOrigin && <p className="text-xs break-all">将连接到 {pairingOrigin}</p>}
          {statusMsg && <p role="alert" className="text-xs text-[var(--vn-danger)]">{statusMsg.text}</p>}
          <Button type="submit" className="w-full" variant="primary" loading={pairing} disabled={!cfg || !pairingJson.trim()}>
            {pairing ? '正在测试连接…' : '配对并测试连接'}
          </Button>
          <Button type="button" className="w-full" variant="outline" disabled={pairing} onClick={openSettings}>
            <Settings className="h-4 w-4" />
            打开配对设置
          </Button>
        </form>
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
                aria-pressed={tab === key}
                onClick={() => { setTab(key); setStatusMsg(null); setPreview(undefined); setSelected(0); }}
                className={cn(
                  'flex items-center justify-center gap-1 py-2 vn-focus-ring rounded-[var(--vn-radius-sm)] transition-colors cursor-pointer',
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
            <div role="status"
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
                <Input value={name} placeholder="网页标题" onChange={(e) => setName(e.target.value)} required />
              </Field>
              <Field label="网址">
                <Input type="url" value={url} placeholder="https://" onChange={(e) => {
                  setUrl(e.target.value);
                  setStatusMsg(null);
                  setLogo('');
                }} required />
              </Field>
              {duplicate && savedUrl !== url.trim() && (
                <p className="text-xs text-[var(--vn-fg-muted)]" role="status">
                  此网址已在「{duplicate.catelog || '未分类'}」中
                </p>
              )}
              <Field label="保存到">
                <Select value={catelogId} onChange={(e) => setCatelogId(e.target.value)}>
                  <option value="">快捷收藏</option>
                  {flatCats.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {'— '.repeat(c.depth)}{c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="标签" hint="用空格或逗号分隔">
                <Input value={tagsRaw} onChange={(e) => setTagsRaw(e.target.value)} placeholder="添加标签" />
              </Field>
              <details className="group">
                <summary className="flex items-center gap-1 cursor-pointer text-xs py-1 text-[var(--vn-fg-muted)]">
                  <ChevronRight className="h-4 w-4 group-open:rotate-90" />
                  短链和备注
                </summary>
                <div className="grid grid-cols-2 gap-2 pt-2">
                  <Field label="自定义短链">
                    <Input value={shortCode} onChange={(e) => setShortCode(e.target.value)} placeholder="短码" />
                  </Field>
                  <Field label="备注">
                    <Input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="补充说明" />
                  </Field>
                </div>
              </details>
              <Button type="submit" variant="primary" loading={saving} disabled={alreadySaved}
                data-testid="ext-save-submit" className="w-full">
                {alreadySaved ? <CheckCircle2 className="h-4 w-4" /> : <BookmarkPlus className="h-4 w-4" />}
                {alreadySaved ? '已收藏' : '保存到 Van Nav'}
              </Button>
            </form>
          )}

          {/* Tab 2: Quick Search */}
          {tab === 'search' && (
            <div className="space-y-2.5 flex-1 flex flex-col">
              <Input
                value={query}
                aria-label="搜索书签"
                onChange={(e) => { setQuery(e.target.value); setSelected(0); }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229 || !filteredTools.length) return;
                  if (e.key === 'Enter') {
                    const tool = filteredTools[selected] ?? filteredTools[0];
                    if (tool) void openResult(tool);
                  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    const count = filteredTools.length;
                    const next = (selected + (e.key === 'ArrowDown' ? 1 : -1) + count) % count;
                    setSelected(next);
                    document.getElementById('result-' + next)?.scrollIntoView({ block: 'nearest' });
                  }
                }}
                placeholder="输入名称、拼音首字母、标签或短链…"
                autoFocus
              />
              <div className="flex-1 max-h-[300px] overflow-y-auto divide-y divide-[var(--vn-border)]/60 vn-surface">
                {filteredTools.map((t, index) => (
                  <button
                    key={t.id}
                    id={'result-' + index}
                    aria-current={selected === index}
                    type="button"
                    onClick={() => openResult(t)}
                    className="block w-full aria-[current=true]:bg-[var(--vn-accent-soft)] px-3 py-2 text-left hover:bg-[var(--vn-bg-subtle)] cursor-pointer transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium truncate">{t.name}</span>
                      <Badge tone="neutral" className="text-[10px]">
                        {t.catelog || '未分类'}
                      </Badge>
                    </div>
                    <div className="text-[11px] text-[var(--vn-fg-subtle)] truncate">{t.url || t.internalUrl}</div>
                  </button>
                ))}
                {filteredTools.length === 0 && (
                  <div className="p-6 text-center text-xs text-[var(--vn-fg-muted)]">{query ? '没有找到相关书签，试试名称或标签' : '还没有书签，先收藏一个网页'}</div>
                )}
              </div>
            </div>
          )}

          {tab === 'sync' && cfg && (
            <div className="space-y-4 text-xs">
              <div className="flex items-center gap-2">
                <FolderSync className="w-5 h-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-sm truncate">书签栏 / {cfg.syncRootFolderName || 'VanNav'}</div>
                  <div className="text-[var(--vn-fg-muted)] mt-1">
                    {{bidirectional: '双向同步', push_only: '仅推送', pull_only: '仅拉取'}[cfg.syncDirection]}
                    {' · '}
                    {{newest_wins: '最新修改优先', server_wins: '服务端优先', client_wins: '浏览器优先', merge: '合并标签'}[cfg.conflictPolicy]}
                  </div>
                </div>
                <Button size="sm" variant="ghost" onClick={openSettings}>调整</Button>
              </div>
              <div className="flex justify-between border-y border-[var(--vn-border)] py-3">
                <span>自动同步</span>
                <span>{!cfg.syncEnabled ? '已关闭' : cfg.syncIntervalMinutes ? '每 ' + cfg.syncIntervalMinutes + ' 分钟及书签变更时' : '书签变更时'}</span>
              </div>
              {cfg.lastSyncError && !statusMsg && (
                <p role="alert" className="break-words text-[var(--vn-danger)]">上次同步失败 · {cfg.lastSyncError}</p>
              )}
              {preview ? (
                <section aria-live="polite" className="space-y-2 tabular-nums">
                  <h2 className="font-semibold text-sm">差异预览</h2>
                  <div className="flex justify-between"><span>推送到 Van Nav</span><span>{preview.toPushFolders} 个文件夹 · {preview.toPushBookmarks} 条书签</span></div>
                  <div className="flex justify-between"><span>拉取到浏览器</span><span>{preview.toPullFolders} 个文件夹 · {preview.toPullBookmarks} 条书签</span></div>
                  <div className={cn('flex justify-between', (preview.toDeleteLocal || preview.toDeleteRemote) && 'text-[var(--vn-danger)] font-semibold')}>
                    <span>将删除</span><span>本地 {preview.toDeleteLocal} 项 · 远程 {preview.toDeleteRemote} 项</span>
                  </div>
                </section>
              ) : (
                <p className="text-[var(--vn-fg-muted)] leading-relaxed">
                  {cfg.lastSyncAt ? '上次同步于 ' + new Date(cfg.lastSyncAt).toLocaleString() : '尚未同步。先预览两端的变更，再决定是否同步。'}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Button disabled={syncing} onClick={() => triggerSync(true)}>
                  {preview ? '刷新预览' : '预览变更'}
                </Button>
                <Button variant="primary" loading={syncing} data-testid="ext-sync-now-btn" onClick={() => triggerSync(false)}>
                  {!syncing && <RefreshCw className="h-4 w-4" />}立即同步
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
