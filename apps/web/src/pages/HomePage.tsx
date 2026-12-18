import { revisionEvent, version } from '../components/LiveUpdates.tsx';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  Compass,
  ExternalLink,
  Flame,
  FolderTree,
  Globe,
  Hash,
  Moon,
  Network,
  Palette,
  RotateCcw,
  Search,
  Settings,
  SquareArrowOutUpRight,
  Sun,
  X,
} from 'lucide-react';
import {
  buildCatelogTree,
  collectDescendantKeys,
  type CatelogTreeNode,
  type NetworkMode,
  type PublicDataPayload,
  type SearchEngine,
  type ThemeMode,
  type Tool,
} from '@van-nav/contracts';
import { Badge, Button, cn } from '@van-nav/ui';
import { api, getCachedAdminPath, isAuthenticated, setCachedAdminPath } from '../lib/api.ts';
import { DESIGN_PRESETS, getPresetManifest } from '../lib/presets.ts';
import { matchTool } from '../lib/search.ts';
import {
  applyThemeAttributes,
  clearPresetOverride,
  getSavedPreset,
  getSavedThemeMode,
  hasLocalPresetOverride,
  savePreset,
  saveThemeMode,
} from '../lib/theme.ts';
import { useToast } from '../lib/toast.tsx';
import {
  clearToolUsage,
  getFrequentTools,
  loadToolUsage,
  recordToolUsage,
  type ToolUsageMap,
} from '../lib/usage.ts';
import { ToolCard } from '../components/ToolCard.tsx';
import { ChromeStoreLink } from '../components/ChromeStoreLink.tsx';
import { ToolIcon } from '../components/ToolIcon.tsx';

const EmbedViewerModal = lazy(() =>
  import('../components/EmbedViewerModal.tsx').then((m) => ({ default: m.EmbedViewerModal })),
);
const ToolFormModal = lazy(() =>
  import('../components/ToolFormModal.tsx').then((m) => ({ default: m.ToolFormModal })),
);
const CommandPalette = lazy(() => import('../components/CommandPalette.tsx'));

function getGridClass(columns: number, compact: boolean, isTopNav: boolean): string {
  switch (columns) {
    case 3:
      return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
    case 4:
      return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';
    case 5:
      return 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5';
    case 6:
      return 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6';
    default:
      if (isTopNav) {
        return compact
          ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';
      }
      return compact
        ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';
  }
}

/** Finds ancestor chain [root, ..., target] for a category ID inside a nested tree. */
function findNodePath(nodes: CatelogTreeNode[], targetId: number | null): CatelogTreeNode[] {
  if (targetId == null) return [];
  for (const n of nodes) {
    if (n.id === targetId) return [n];
    const sub = findNodePath(n.children, targetId);
    if (sub.length > 0) return [n, ...sub];
  }
  return [];
}

function searchUrl(engine: SearchEngine, query: string) {
  try {
    const url = new URL(engine.baseUrl);
    if (!['https:', 'http:'].includes(url.protocol)) return;
    url.searchParams.set(engine.queryParam || 'q', query.trim());
    return url.href;
  } catch {
    return;
  }
}

export function HomePage() {
  const navigate = useNavigate();
  const toast = useToast();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [payload, setPayload] = useState<PublicDataPayload | null>(null);
  const [engines, setEngines] = useState<SearchEngine[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState('');
  const [selectedCatId, setSelectedCatId] = useState<number | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [networkMode, setNetworkMode] = useState<NetworkMode>(() =>
    (window.localStorage.getItem('vn_network_mode') as NetworkMode) || 'external',
  );
  const [jumpBlankOverride, setJumpBlankOverride] = useState<boolean | null>(() => {
    const raw = window.localStorage.getItem('vn_jump_blank');
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return null;
  });
  const defaultCatApplied = useRef(false);
  const themeMenu = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState('');

  const [themeMode, setThemeMode] = useState<ThemeMode>(() => getSavedThemeMode('system'));
  const [resolvedDark, setResolvedDark] = useState(false);
  const [preset, setPreset] = useState<string>(() => getSavedPreset('classic'));
  const [localOverride, setLocalOverride] = useState<boolean>(() => hasLocalPresetOverride());

  const [embedTarget, setEmbedTarget] = useState<{ tool: Tool; url: string } | null>(null);
  const [editingTool, setEditingTool] = useState<Tool | null>(null);
  const [presetPopoverOpen, setPresetPopoverOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [usageMap, setUsageMap] = useState<ToolUsageMap>(() => loadToolUsage());

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError('');
      const data = await api.getPublicData();
      if (data.authRequired) {
        navigate('/login', { replace: true, state: { returnTo: '/' } });
        return;
      }
      if (!data.setting || !Array.isArray(data.tools) || !Array.isArray(data.catelogs)) {
        throw new Error('服务返回的导航数据不完整');
      }
      setPayload(data);
      if (data.setting?.adminPath) {
        setCachedAdminPath(data.setting.adminPath);
      }
      if (!defaultCatApplied.current && data.setting?.defaultCatelogId > 0) {
        if (data.catelogs.some((c) => c.id === data.setting.defaultCatelogId)) {
          setSelectedCatId(data.setting.defaultCatelogId);
        }
        defaultCatApplied.current = true;
      }
      const nextTheme = data.setting.hideThemeSwitch
        ? data.setting.defaultTheme || 'system'
        : getSavedThemeMode(data.setting.defaultTheme || 'system');
      const nextPreset = data.setting.hideThemeSwitch
        ? data.setting.themePreset || 'classic'
        : getSavedPreset(data.setting.themePreset || 'classic');
      setThemeMode(nextTheme);
      setPreset(nextPreset);
      setLocalOverride(hasLocalPresetOverride());
      setResolvedDark(applyThemeAttributes(nextTheme, nextPreset) === 'dark');
    } catch (err) {
      setLoadError((err as Error).message || '加载导航数据失败');
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    loadAll();
    api.getEnabledSearchEngines().then(setEngines).catch(() => {});
  }, [loadAll]);

  // Update data in place. Keep focus, search, filters and any open editor.
  useEffect(() => {
    if (!payload || editingTool || loading) return;
    let cancelled = false;
    let pending = false;
    const sync = async (event: Event) => {
      const revision = (event as CustomEvent<number | undefined>).detail;
      if (pending || (revision !== undefined && revision === payload.revision && payload.isLogin === isAuthenticated())) return;
      pending = true;
      try {
        const data = await api.getPublicData();
        if (cancelled) return;
        if (data.authRequired) {
          navigate('/login', {replace:true, state:{returnTo:'/'}});
          return;
        }
        if (!data.setting || !Array.isArray(data.tools) || !Array.isArray(data.catelogs)) return;
        setPayload(data);
        setSelectedCatId(id => data.catelogs.some(c => c.id === id) ? id : null);
        setSelectedTag(tag => tag && data.tags?.includes(tag) ? tag : null);
      } catch { /* Retry on the next revision check. */ }
      finally { pending = false; }
    };
    window.addEventListener(revisionEvent, sync);
    return () => { cancelled = true; window.removeEventListener(revisionEvent, sync); };
  }, [payload, editingTool, loading, navigate]);

  // Apply document title, favicon, and custom CSS
  useEffect(() => {
    if (!payload?.setting) return;
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const originalIcon = icon?.href;
    const previousTitle = document.title;
    const favicon = payload.setting.favicon?.trim();
    if (icon && favicon && !/^\/?favicon\.ico$/.test(favicon)) icon.href = favicon;
    document.title = payload.setting.title || 'Van Nav';

    const styleId = 'vannav-custom-css';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (payload.setting.customCSS?.trim()) {
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = styleId;
        document.head.appendChild(styleEl);
      }
      styleEl.textContent = payload.setting.customCSS;
    } else if (styleEl) {
      styleEl.remove();
    }
    return () => {
      styleEl?.remove();
      if (icon && originalIcon) icon.href = originalIcon;
      document.title = previousTitle;
    };
  }, [payload?.setting]);

  useEffect(() => {
    if (themeMode !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setResolvedDark(applyThemeAttributes(themeMode, preset) === 'dark');
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [themeMode, preset]);

  useEffect(() => {
    if (!presetPopoverOpen) return;
    const dismiss = (e: Event) => {
      if (!themeMenu.current?.contains(e.target as Node)) setPresetPopoverOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [presetPopoverOpen]);

  const catTree = useMemo(
    () => buildCatelogTree(payload?.catelogs ?? [], payload?.tools ?? []),
    [payload?.catelogs, payload?.tools],
  );

  const catPathById = useMemo(() => {
    const map = new Map<number, string>();
    const walk = (nodes: CatelogTreeNode[]) => {
      for (const n of nodes) {
        map.set(n.id, n.path);
        walk(n.children);
      }
    };
    walk(catTree);
    return map;
  }, [catTree]);

  const selectedPath = useMemo(
    () => findNodePath(catTree, selectedCatId),
    [catTree, selectedCatId],
  );

  const filteredTools = useMemo(() => {
    const all = payload?.tools ?? [];
    const descKeys =
      selectedCatId != null ? collectDescendantKeys(catTree, selectedCatId) : null;

    return all.filter((tool) => {
      if (descKeys) {
        const matchById = tool.catelogId != null && descKeys.ids.has(tool.catelogId);
        const matchByName = Boolean(tool.catelog && descKeys.names.has(tool.catelog));
        if (tool.catelogId ? !matchById : !matchByName) return false;
      }
      if (selectedTag && !(tool.tags || []).includes(selectedTag)) {
        return false;
      }
      if (query.trim() && !matchTool(tool, query)) {
        return false;
      }
      return true;
    });
  }, [payload?.tools, catTree, selectedCatId, selectedTag, query]);

  const hasInternalUrls = useMemo(
    () => Boolean(payload?.tools?.some((t) => Boolean(t.internalUrl))),
    [payload?.tools],
  );

  const frequentTools = useMemo(
    () => getFrequentTools(payload?.tools ?? [], usageMap, 6),
    [payload?.tools, usageMap],
  );

  const handleRecordUse = useCallback((tool: Tool) => {
    setUsageMap(recordToolUsage(tool.id));
  }, []);

  const handleClearFrequent = useCallback(() => {
    setUsageMap(clearToolUsage());
    toast.info('已清空「最近常用」记录');
  }, [toast]);

  const setting = payload?.setting;
  const siteConfig = payload?.siteConfig;
  const activeManifest = getPresetManifest(preset);
  const isTopNav = activeManifest.layout === 'topnav';
  const effectiveJumpBlank = (setting?.hideToggleJumpTarget ? null : jumpBlankOverride) ?? (setting?.jumpTargetBlank !== false);
  const effectiveIconMode = siteConfig?.noImageMode ? 'none' : setting?.iconMode || 'cached';
  const compact = Boolean(siteConfig?.compactMode);
  const loggedIn = Boolean(payload?.isLogin);
  const showAdmin = Boolean(setting && !setting.hideAdmin);
  const adminHref = setting?.adminPath || getCachedAdminPath();
  const adminTarget = loggedIn ? `${adminHref}/tools` : '/login';
  const containerWidthClass =
    setting?.layoutWidth === 'full'
      ? 'max-w-none'
      : setting?.layoutWidth === 'wide'
        ? 'max-w-[1720px]'
        : isTopNav
          ? 'max-w-[1200px]'
          : 'max-w-[1440px]';

  const toggleDark = () => {
    const next: ThemeMode = resolvedDark ? 'light' : 'dark';
    setThemeMode(next);
    saveThemeMode(next);
    setResolvedDark(applyThemeAttributes(next, preset) === 'dark');
  };

  const selectPreset = (nextPreset: string) => {
    setPreset(nextPreset);
    savePreset(nextPreset);
    setLocalOverride(true);
    setResolvedDark(applyThemeAttributes(themeMode, nextPreset) === 'dark');
    setPresetPopoverOpen(false);
  };

  const resetPresetToSiteDefault = () => {
    clearPresetOverride();
    const siteDefault = setting?.themePreset || 'classic';
    setPreset(siteDefault);
    setLocalOverride(false);
    setResolvedDark(applyThemeAttributes(themeMode, siteDefault) === 'dark');
    setPresetPopoverOpen(false);
  };

  const toggleNetworkMode = () => {
    const next: NetworkMode = networkMode === 'external' ? 'internal' : 'external';
    setNetworkMode(next);
    window.localStorage.setItem('vn_network_mode', next);
    toast.info(next === 'internal' ? '已切换至内网地址模式' : '已切换至外网地址模式');
  };

  const toggleJumpBlank = () => {
    const next = !effectiveJumpBlank;
    setJumpBlankOverride(next);
    window.localStorage.setItem('vn_jump_blank', String(next));
    toast.info(next ? '已切换为新标签页打开' : '已切换为当前页直接跳转');
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`已复制${label}`);
    } catch {
      toast.error('复制失败，请检查剪贴板权限');
    }
  };

  const openToolDirectly = useCallback(
    (tool: Tool) => {
      handleRecordUse(tool);
      const resolvedUrl =
        !tool.url || (networkMode === 'internal' && tool.internalUrl)
          ? tool.internalUrl
          : tool.url;
      if (setting?.enableIframeEmbed !== false && tool.openMode === 'iframe') {
        setEmbedTarget({ tool, url: resolvedUrl });
        return;
      }
      const target =
        tool.openMode === 'self'
          ? '_self'
          : tool.openMode === 'blank'
            ? '_blank'
            : effectiveJumpBlank
              ? '_blank'
              : '_self';
      window.open(resolvedUrl, target, target === '_blank' ? 'noopener,noreferrer' : undefined);
    },
    [effectiveJumpBlank, handleRecordUse, networkMode, setting?.enableIframeEmbed],
  );

  // Keyboard shortcuts: instant type-to-search, Cmd/Ctrl+K command palette, Cmd/Ctrl+1..9
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (editingTool || embedTarget || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      if (presetPopoverOpen && e.key === 'Escape') {
        setPresetPopoverOpen(false);
        themeMenu.current?.querySelector('button')?.focus();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (paletteOpen) return;

      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (!inInput && showAdmin && e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyA') {
        e.preventDefault();
        navigate(adminTarget);
        return;
      }
      if (target === searchInputRef.current && query.trim() && (e.metaKey || e.ctrlKey) && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const item = filteredTools[idx];
        if (item) {
          e.preventDefault();
          openToolDirectly(item);
        }
        return;
      }

      if (e.key === 'Escape' && query) {
        setQuery('');
        return;
      }

      if (!inInput && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.length === 1 && e.key !== ' ') {
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingTool, embedTarget, paletteOpen, filteredTools, presetPopoverOpen, query, openToolDirectly, showAdmin, navigate, adminTarget]);

  const handleSearchEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !query.trim() || e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (filteredTools.length > 0) {
      openToolDirectly(filteredTools[0]);
    } else if (query.trim() && engines.length > 0 && payload?.setting?.enableSearchEngine !== false) {
      const primary = engines[0];
      const url = searchUrl(primary, query);
      if (!url) return toast.error('搜索引擎地址无效');
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const renderSidebarCategoryItem = (node: CatelogTreeNode) => {
    const active = selectedCatId === node.id;
    return (
      <div key={node.id} className="space-y-0.5">
        <button
          type="button"
          aria-pressed={active}
          onClick={() => setSelectedCatId(active ? null : node.id)}
          style={{ paddingLeft: `${10 + node.depth * 14}px` }}
          className={cn(
            'w-full flex items-center justify-between gap-2 pr-2.5 py-1.5 text-sm rounded-[var(--vn-radius-sm)] transition-colors cursor-pointer text-left',
            active
              ? 'bg-[var(--vn-accent-soft)] text-[var(--vn-accent)] font-medium'
              : 'text-[var(--vn-fg-muted)] hover:text-[var(--vn-fg)] hover:bg-[var(--vn-bg-subtle)]',
          )}
        >
          <span className="flex items-center gap-1.5 truncate">
            {node.depth > 0 && <ChevronRight className="h-3 w-3 shrink-0 opacity-60" />}
            <span className="truncate">{node.name}</span>
          </span>
          <span className="vn-mono text-[11px] opacity-70 shrink-0">{node.toolCount}</span>
        </button>
        {node.children.length > 0 && (
          <div className="space-y-0.5">{node.children.map(renderSidebarCategoryItem)}</div>
        )}
      </div>
    );
  };

  const renderToolbar = () => (
    <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
      {hasInternalUrls && (
        <Button
          size="sm"
          variant={networkMode === 'internal' ? 'primary' : 'outline'}
          onClick={toggleNetworkMode}
          aria-pressed={networkMode === 'internal'}
          title="切换外网/内网访问地址"
        >
          {networkMode === 'internal' ? (
            <Network className="h-3.5 w-3.5" />
          ) : (
            <Globe className="h-3.5 w-3.5" />
          )}
          <span className="hidden md:inline">{networkMode === 'internal' ? '内网' : '外网'}</span>
        </Button>
      )}

      {!setting?.hideToggleJumpTarget && (
        <Button
          size="sm"
          variant="outline"
          onClick={toggleJumpBlank}
          title={effectiveJumpBlank ? '当前：新标签页打开（点击切换当前页）' : '当前：当前页跳转（点击切换新标签）'}
          aria-pressed={effectiveJumpBlank}
          data-testid="toggle-jump-target-btn"
        >
          {effectiveJumpBlank ? (
            <SquareArrowOutUpRight className="h-3.5 w-3.5" />
          ) : (
            <ExternalLink className="h-3.5 w-3.5" />
          )}
          <span className="hidden xl:inline">{effectiveJumpBlank ? '新标签' : '当前页'}</span>
        </Button>
      )}

      {/* Theme preset switcher */}
      {!setting?.hideThemeSwitch && <div ref={themeMenu} className="sm:relative">
        <Button
          size="icon"
          variant="ghost"
          title="更换主题风格"
          aria-label="切换设计风格"
          aria-expanded={presetPopoverOpen}
          data-testid="theme-switcher-btn"
          onClick={() => setPresetPopoverOpen((o) => !o)}
        >
          <Palette className="h-4 w-4" />
        </Button>
        {presetPopoverOpen && (
          <div className="absolute max-sm:right-4 max-sm:top-full sm:right-0 mt-2 w-64 max-h-[70dvh] overflow-y-auto p-2 vn-surface bg-[var(--vn-surface-elevated)] shadow-[var(--vn-shadow-lg)] z-40 space-y-1">
            <div className="px-2 py-1 flex items-center justify-between text-[11px] font-medium text-[var(--vn-fg-subtle)]">
              <span>切换主题系统</span>
              {localOverride && (
                <button
                  type="button"
                  onClick={resetPresetToSiteDefault}
                  className="inline-flex items-center gap-1 text-[var(--vn-accent)] hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  恢复默认
                </button>
              )}
            </div>
            {DESIGN_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={preset === p.id}
                data-testid={`quick-preset-${p.id}`}
                onClick={() => selectPreset(p.id)}
                className={cn(
                  'w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left rounded-[var(--vn-radius-sm)] text-xs cursor-pointer transition-colors',
                  preset === p.id
                    ? 'bg-[var(--vn-accent-soft)] text-[var(--vn-accent)] font-medium'
                    : 'text-[var(--vn-fg)] hover:bg-[var(--vn-bg-subtle)]',
                )}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate">{p.name}</span>
                    <span className="text-[10px] px-1 py-0 rounded bg-[var(--vn-bg-subtle)] text-[var(--vn-fg-subtle)] shrink-0">
                      {p.layout === 'topnav' ? '顶栏' : '侧栏'}
                    </span>
                  </div>
                  <div className="text-[10px] text-[var(--vn-fg-subtle)] truncate">{p.tagline}</div>
                </div>
                <span
                  className="h-3.5 w-3.5 rounded-full border border-[var(--vn-border-strong)] shrink-0"
                  style={{
                    backgroundColor: resolvedDark ? p.preview.darkAccent : p.preview.lightAccent,
                  }}
                />
              </button>
            ))}
          </div>
        )}
      </div>}

      {!setting?.hideThemeSwitch && (
        <Button
          size="icon"
          variant="ghost"
          onClick={toggleDark}
          title={resolvedDark ? '切换浅色模式' : '切换暗色模式'}
          aria-pressed={resolvedDark}
          aria-label="切换明暗主题"
        >
          {resolvedDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
      )}

      {showAdmin && (
        <Link
          to={adminTarget}
          title="进入管理后台 (Alt + Shift + A)" aria-keyshortcuts="Alt+Shift+A"
          aria-label={loggedIn ? '管理后台' : '登录管理后台'}
          data-testid="admin-entry-link"
          className="inline-flex items-center gap-1.5 h-9 px-3 text-sm font-medium rounded-[var(--vn-radius-sm)] border border-[var(--vn-border)] bg-[var(--vn-surface)] text-[var(--vn-fg)] hover:bg-[var(--vn-surface-hover)] transition-colors"
        >
          <Settings className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{loggedIn ? '管理后台' : '登录后台'}</span>
        </Link>
      )}
    </div>
  );

  const renderSearchBox = (centered = false) => (
    <div className={cn('relative w-full', centered ? 'max-w-xl mx-auto' : 'order-last basis-full sm:order-none sm:flex-1 sm:max-w-xl min-w-0')}>
      <Search className="h-4 w-4 text-[var(--vn-fg-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        ref={searchInputRef}
        type="search"
        aria-label="搜索书签和工具"
        data-testid="home-search-input"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={handleSearchEnter}
        placeholder="搜索书签、标签或短链"
        className={cn(
          'vn-home-search w-full pl-10 pr-16 text-base sm:text-sm bg-[var(--vn-bg-subtle)] text-[var(--vn-fg)] placeholder:text-[var(--vn-fg-subtle)] border border-[var(--vn-border)] vn-focus-ring transition-all',
          centered ? 'h-11 rounded-[var(--vn-radius-md)]' : 'h-10 rounded-[var(--vn-radius-pill)]',
        )}
      />
      {query ? (
        <button
          type="button"
          onClick={() => { setQuery(''); searchInputRef.current?.focus(); }}
          aria-label="清空搜索"
          className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--vn-fg-subtle)] hover:text-[var(--vn-fg)] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : (
        <button
          type="button"
          data-testid="open-command-palette-btn"
          onClick={() => setPaletteOpen(true)}
          aria-label="打开命令面板" title="打开命令面板 (Ctrl / ⌘ + K)"
          className="vn-mono inline-flex min-h-7 sm:min-h-0 items-center px-1.5 py-0.5 text-[11px] rounded border border-[var(--vn-border)] bg-[var(--vn-surface)] text-[var(--vn-fg-subtle)] hover:text-[var(--vn-accent)] hover:border-[var(--vn-accent)]/50 absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer transition-colors"
        >
          <span className="sm:hidden">命令</span><span className="hidden sm:inline">{/Mac/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</span>
        </button>
      )}
    </div>
  );

  // Horizontal category tabs for Classic / Editorial / Glass (`topnav` layout)
  const renderTopCategoryBar = () => {
    if (catTree.length === 0) return null;
    const activeRoot = selectedPath[0] ?? null;
    // Build nested sub-category rows along the selected path
    const subRows: Array<{ parent: CatelogTreeNode; children: CatelogTreeNode[] }> = [];
    for (const node of selectedPath) {
      if (node.children.length > 0) {
        subRows.push({ parent: node, children: node.children });
      }
    }

    return (
      <div data-testid="topnav-category-bar" className="space-y-2">
        <div className="flex items-center justify-center flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={selectedCatId === null}
            onClick={() => setSelectedCatId(null)}
            className={cn(
              'px-3.5 py-1.5 text-sm rounded-[var(--vn-radius-sm)] border transition-colors cursor-pointer',
              selectedCatId === null
                ? 'bg-[var(--vn-accent)] text-[var(--vn-accent-fg)] border-transparent font-medium'
                : 'bg-[var(--vn-surface)] text-[var(--vn-fg-muted)] border-[var(--vn-border)] hover:border-[var(--vn-border-strong)] hover:text-[var(--vn-fg)]',
            )}
          >
            全部工具
          </button>
          {catTree.map((root) => {
            const isActive = activeRoot?.id === root.id;
            return (
              <button
                key={root.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => setSelectedCatId(selectedCatId === root.id ? null : root.id)}
                className={cn(
                  'max-w-full break-all inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm rounded-[var(--vn-radius-sm)] border transition-colors cursor-pointer',
                  isActive
                    ? 'bg-[var(--vn-accent)] text-[var(--vn-accent-fg)] border-transparent font-medium'
                    : 'bg-[var(--vn-surface)] text-[var(--vn-fg-muted)] border-[var(--vn-border)] hover:border-[var(--vn-border-strong)] hover:text-[var(--vn-fg)]',
                )}
              >
                <span>{root.name}</span>
                {root.children.length > 0 && <ChevronRight className="h-3 w-3 opacity-70" />}
              </button>
            );
          })}
        </div>

        {/* Nested sub-category rows (expanded cleanly under selected parent) */}
        {subRows.map(({ parent, children }) => (
          <div key={parent.id} className="flex items-center justify-center flex-wrap gap-1.5">
            <span className="text-xs text-[var(--vn-fg-subtle)] mr-1">{parent.name} /</span>
            {children.map((child) => {
              const active = selectedCatId === child.id || selectedPath.some((p) => p.id === child.id);
              return (
                <button
                  key={child.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedCatId(selectedCatId === child.id ? parent.id : child.id)}
                  className={cn(
                    'max-w-full truncate px-2.5 py-1 text-xs rounded-[var(--vn-radius-sm)] border transition-colors cursor-pointer',
                    active
                      ? 'bg-[var(--vn-accent-soft)] text-[var(--vn-accent)] border-[var(--vn-accent)]/40 font-medium'
                      : 'bg-[var(--vn-bg-subtle)] text-[var(--vn-fg-muted)] border-[var(--vn-border)] hover:text-[var(--vn-fg)]',
                  )}
                >
                  {child.name}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    );
  };

  const renderMainContent = () => (
    <main className="flex-1 min-w-0 space-y-5">
      {/* Tag filter bar */}
      {(payload?.tags?.length ?? 0) > 0 && (
        <div className={cn('flex items-center gap-1.5 flex-wrap', isTopNav && 'justify-center')}>
          <span className="inline-flex items-center gap-1 text-xs text-[var(--vn-fg-subtle)] mr-1">
            <Hash className="h-3.5 w-3.5" />
            标签
          </span>
          {payload!.tags.map((tag) => {
            const active = selectedTag === tag;
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedTag(active ? null : tag)}
                className={cn(
                  'max-w-full truncate px-2.5 py-1 text-xs rounded-[var(--vn-radius-pill)] border transition-colors cursor-pointer',
                  active
                    ? 'bg-[var(--vn-accent)] text-[var(--vn-accent-fg)] border-transparent font-medium'
                    : 'bg-[var(--vn-surface)] text-[var(--vn-fg-muted)] border-[var(--vn-border)] hover:border-[var(--vn-border-strong)] hover:text-[var(--vn-fg)]',
                )}
              >
                #{tag}
              </button>
            );
          })}
          {filteredTools.length > 0 && (selectedTag || selectedCatId !== null || query) && (
            <button
              type="button"
              onClick={() => {
                setSelectedTag(null);
                setSelectedCatId(null);
                setQuery('');
              }}
              className="px-2 py-1 text-xs text-[var(--vn-fg-subtle)] hover:text-[var(--vn-danger)] cursor-pointer"
            >
              清除筛选
            </button>
          )}
        </div>
      )}

      {/* External Search Engines Strip when typing */}
      {query.trim() && setting?.enableSearchEngine !== false && engines.length > 0 && (
        <div className="vn-surface p-3 flex items-center gap-2 flex-wrap">
          <span className="text-xs text-[var(--vn-fg-subtle)]">
            使用外部搜索引擎检索 “{query.trim()}”：
          </span>
          {engines.map((eng) => (
            <a
              key={eng.id}
              href={searchUrl(eng, query)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-[var(--vn-radius-sm)] bg-[var(--vn-bg-subtle)] text-[var(--vn-fg)] hover:bg-[var(--vn-accent-soft)] hover:text-[var(--vn-accent)] transition-colors"
            >
              {eng.name}
            </a>
          ))}
        </div>
      )}

      {/* Frequently used strip (visible on unfiltered homepage once user has click history) */}
      {!loading && frequentTools.length > 0 && !query.trim() && selectedCatId === null && !selectedTag && (
        <section
          data-testid="frequent-tools-strip"
          className="vn-surface p-3 flex flex-col gap-2"
        >
          <div className="flex items-center justify-between text-xs text-[var(--vn-fg-subtle)]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--vn-fg-muted)]">
              <Flame className="h-3.5 w-3.5 text-[var(--vn-accent)]" />
              最近常用
            </span>
            <button
              type="button"
              onClick={handleClearFrequent}
              className="hover:text-[var(--vn-fg)] cursor-pointer transition-colors"
            >
              清空
            </button>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {frequentTools.map((tool) => {
              const resolvedUrl =
                !tool.url || (networkMode === 'internal' && tool.internalUrl)
                  ? tool.internalUrl
                  : tool.url;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => openToolDirectly(tool)}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-[var(--vn-radius-sm)] border border-[var(--vn-border)] bg-[var(--vn-bg-subtle)] hover:border-[var(--vn-accent)]/50 hover:text-[var(--vn-accent)] text-xs font-medium text-[var(--vn-fg)] transition-colors cursor-pointer"
                >
                  <ToolIcon
                    name={tool.name}
                    logo={tool.logo}
                    url={resolvedUrl}
                    iconMode={effectiveIconMode}
                    faviconFallback={setting?.faviconFallback || 'letter'}
                    compact
                  />
                  <span className="truncate max-w-[140px]">{tool.name}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Tool cards grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="vn-surface h-28 animate-pulse bg-[var(--vn-bg-subtle)]"
            />
          ))}
        </div>
      ) : loadError ? (
        <div role="alert" className="vn-surface p-8 text-center space-y-3">
          <p className="text-sm break-words">加载导航失败 · {loadError}</p>
          <Button variant="outline" onClick={loadAll}>重新加载</Button>
        </div>
      ) : filteredTools.length === 0 ? (
        <div className="vn-surface py-16 text-center space-y-3">
          <p className="text-sm text-[var(--vn-fg-muted)]">没有匹配的书签或工具</p>
          {query || selectedCatId != null || selectedTag ? (
            <Button variant="outline" onClick={() => {
              setQuery('');
              setSelectedCatId(null);
              setSelectedTag(null);
              searchInputRef.current?.focus();
            }}>清除筛选</Button>
          ) : showAdmin && loggedIn && (
            <Link
              to={`${adminHref}/tools`}
              className="inline-flex items-center gap-1.5 text-xs text-[var(--vn-accent)] hover:underline"
            >
              前往管理后台添加工具 →
            </Link>
          )}
        </div>
      ) : (
        <div
          data-testid="tools-grid"
          className={cn(
            'grid gap-4',
            getGridClass(setting?.gridColumns ?? 0, compact, isTopNav),
          )}
        >
          {filteredTools.map((tool, index) => (
            <ToolCard
              key={tool.id}
              tool={tool}
              shortcutIndex={query.trim() ? index : undefined}
              networkMode={networkMode}
              jumpTargetBlank={effectiveJumpBlank}
              iconMode={effectiveIconMode}
              faviconFallback={setting?.faviconFallback || 'letter'}
              compact={compact}
              enableShortlink={setting?.enableShortlink !== false}
              enableIframeEmbed={setting?.enableIframeEmbed !== false}
              categoryPath={
                tool.catelogId ? catPathById.get(tool.catelogId) : tool.catelog
              }
              isLoggedIn={loggedIn}
              onCopyUrl={handleCopy}
              onOpenIframe={(t, resolvedUrl) => setEmbedTarget({ tool: t, url: resolvedUrl })}
              onQuickEdit={(t) => setEditingTool(t)}
              onRecordUse={handleRecordUse}
            />
          ))}
        </div>
      )}
    </main>
  );

  return (
    <div className="min-h-screen flex flex-col" data-layout={activeManifest.layout}>
      {isTopNav ? (
        /* Classic / Editorial / Glass: clean top header + centered hero search + horizontal categories */
        <>
          <header className="w-full border-b border-[var(--vn-border)]/70 bg-[var(--vn-surface)]/75 backdrop-blur-md sticky top-0 z-30">
            <div className={cn(containerWidthClass, 'mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-1 sm:gap-4')}>
              <div className="flex items-center gap-2 min-w-0">
                <div className="shrink-0 h-7 w-7 rounded-[var(--vn-radius-sm)] bg-[var(--vn-accent)] text-[var(--vn-accent-fg)] flex items-center justify-center">
                  <Compass className="h-4 w-4" />
                </div>
                <span className="vn-display truncate font-semibold text-base tracking-tight text-[var(--vn-fg)]">
                  {setting?.title || 'Van Nav'}
                </span>
              </div>
              {renderToolbar()}
            </div>
          </header>

          {setting?.customHeader && (
            <div
              className={cn(containerWidthClass, 'w-full mx-auto px-4 sm:px-6 pt-4 text-sm text-[var(--vn-fg-muted)] text-center')}
              dangerouslySetInnerHTML={{ __html: setting.customHeader }}
            />
          )}

          <div className={cn(containerWidthClass, 'w-full mx-auto px-4 sm:px-6 pt-8 pb-16 flex-1 space-y-6')}>
            {renderSearchBox(true)}
            {renderTopCategoryBar()}
            {renderMainContent()}
          </div>
        </>
      ) : (
        /* Studio / Terminal: sticky command bar + left nested category tree sidebar */
        <>
          <header className="sticky top-0 z-30 border-b border-[var(--vn-border)] bg-[var(--vn-surface)]/85 backdrop-blur-md">
            <div className={cn(containerWidthClass, 'mx-auto px-4 sm:px-6 py-2 sm:py-0 sm:h-16 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-4')}>
              <div className="flex items-center gap-2.5 min-w-0 max-sm:flex-1 sm:max-w-[24%]">
                <div className="shrink-0 h-8 w-8 rounded-[var(--vn-radius-sm)] bg-[var(--vn-accent)] text-[var(--vn-accent-fg)] flex items-center justify-center max-[360px]:hidden shadow-[var(--vn-shadow-sm)]">
                  <Compass className="h-4 w-4" />
                </div>
                <span className="vn-display truncate font-semibold text-base tracking-tight text-[var(--vn-fg)]">
                  {setting?.title || 'Van Nav'}
                </span>
              </div>
              {renderSearchBox(false)}
              {renderToolbar()}
            </div>
          </header>

          {setting?.customHeader && (
            <div
              className={cn(containerWidthClass, 'w-full mx-auto px-4 sm:px-6 pt-4 text-sm text-[var(--vn-fg-muted)]')}
              dangerouslySetInnerHTML={{ __html: setting.customHeader }}
            />
          )}

          <div className={cn(containerWidthClass, 'w-full mx-auto px-4 sm:px-6 pt-6 pb-16 flex-1 flex flex-col lg:flex-row gap-6')}>
            {catTree.length > 0 && (
              <aside data-testid="sidebar-category-tree" className="lg:w-60 shrink-0">
                <div className="vn-surface p-3 lg:sticky lg:top-20 space-y-1">
                  <div className="flex items-center justify-between px-2.5 py-1 text-xs font-medium text-[var(--vn-fg-subtle)]">
                    <span className="inline-flex items-center gap-1.5">
                      <FolderTree className="h-3.5 w-3.5" />
                      分类目录
                    </span>
                    <span className="vn-mono">{payload?.tools.length ?? 0}</span>
                  </div>
                  <button
                    type="button"
                    aria-pressed={selectedCatId === null}
                    onClick={() => setSelectedCatId(null)}
                    className={cn(
                      'w-full flex items-center justify-between px-2.5 py-1.5 text-sm rounded-[var(--vn-radius-sm)] transition-colors cursor-pointer',
                      selectedCatId === null
                        ? 'bg-[var(--vn-accent-soft)] text-[var(--vn-accent)] font-medium'
                        : 'text-[var(--vn-fg-muted)] hover:text-[var(--vn-fg)] hover:bg-[var(--vn-bg-subtle)]',
                    )}
                  >
                    <span>全部工具</span>
                    <span className="vn-mono text-[11px] opacity-70">{payload?.tools.length ?? 0}</span>
                  </button>
                  <div className="max-h-[22dvh] lg:max-h-[calc(100vh-12rem)] overflow-y-auto space-y-0.5 pt-1 pb-2">
                    {catTree.map(renderSidebarCategoryItem)}
                  </div>
                </div>
              </aside>
            )}
            {renderMainContent()}
          </div>
        </>
      )}

      {/* Footer */}
      <footer className="border-t border-[var(--vn-border)] py-4 px-4 sm:px-6 text-xs text-[var(--vn-fg-subtle)]">
        <div className={cn(containerWidthClass, 'mx-auto flex flex-wrap items-center justify-between gap-2')}>
          <div className="flex items-center gap-3">
            <span>{setting?.title || 'Van Nav'}</span>
            {setting?.govRecord && <span>{setting.govRecord}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {setting?.customFooter && (
              <span dangerouslySetInnerHTML={{ __html: setting.customFooter }} />
            )}
            <ChromeStoreLink className="text-[var(--vn-fg-muted)] hover:text-[var(--vn-accent)]">
              安装 Chrome 扩展
            </ChromeStoreLink>
            {!setting?.hideGithub && (
              <a
                href="https://github.com/Mereithhh/van-nav"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[var(--vn-fg)]"
              >
                GitHub
              </a>
            )}
            <Badge tone="neutral">v{version}</Badge>
          </div>
        </div>
      </footer>

      {/* Lazy-loaded modals & ⌘K Command Palette */}
      <Suspense fallback={null}>
        {paletteOpen && (
          <CommandPalette
            open={paletteOpen}
            onOpenChange={setPaletteOpen}
            tools={payload?.tools ?? []}
            networkMode={networkMode}
            hasInternalUrls={hasInternalUrls}
            resolvedDark={resolvedDark}
            effectiveJumpBlank={effectiveJumpBlank}
            activePreset={preset}
            hideTheme={setting?.hideThemeSwitch}
            hideAdmin={!showAdmin}
            hideJump={setting?.hideToggleJumpTarget}
            iconMode={effectiveIconMode}
            faviconFallback={setting?.faviconFallback || 'letter'}
            loggedIn={loggedIn}
            hasFrequentUsage={frequentTools.length > 0}
            onOpenTool={openToolDirectly}
            onSelectPreset={selectPreset}
            onToggleDark={toggleDark}
            onToggleNetwork={toggleNetworkMode}
            onToggleJumpBlank={toggleJumpBlank}
            onGoAdmin={() => navigate(adminTarget)}
            onClearFrequent={handleClearFrequent}
          />
        )}

        {embedTarget && (
          <EmbedViewerModal target={embedTarget} onClose={() => setEmbedTarget(null)} />
        )}

        {editingTool && (
          <ToolFormModal
            open={Boolean(editingTool)}
            onOpenChange={(open) => {
              if (!open) setEditingTool(null);
            }}
            editingTool={editingTool}
            catelogs={payload?.catelogs ?? []}
            onCatelogCreated={loadAll}
            onSubmit={async (formData) => {
              if (!editingTool) return;
              await api.updateTool({ ...formData, id: editingTool.id });
              toast.success('已更新工具');
              await loadAll();
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
