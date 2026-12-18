import { ReleaseNotice } from '../../components/ReleaseNotice.tsx';
import { ChromeStoreLink } from '../../components/ChromeStoreLink.tsx';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BookmarkCheck,
  Compass,
  FolderTree,
  Home,
  KeyRound,
  LogOut,
  Moon,
  Puzzle,
  Search,
  Settings,
  ShieldAlert,
  Sun,
  Wrench,
} from 'lucide-react';
import type { AdminAllPayload, ThemeMode } from '@van-nav/contracts';
import { Button, cn } from '@van-nav/ui';
import { api, isAuthenticated, setAuthToken, setCachedAdminPath } from '../../lib/api.ts';
import { applyThemeAttributes, getSavedPreset, getSavedThemeMode, saveThemeMode } from '../../lib/theme.ts';
import { useToast } from '../../lib/toast.tsx';

interface AdminContextValue {
  data: AdminAllPayload | null;
  loading: boolean;
  refresh: () => Promise<void>;
  adminBasePath: string;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export function useAdminData() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdminData must be used inside AdminLayout');
  return ctx;
}

const NAV_ITEMS = [
  { slug: 'tools', label: '工具与书签', icon: Wrench },
  { slug: 'categories', label: '多级分类', icon: FolderTree },
  { slug: 'bookmarks', label: '书签导入与同步', icon: BookmarkCheck },
  { slug: 'search-engines', label: '搜索引擎', icon: Search },
  { slug: 'tokens', label: 'API Token / MCP', icon: KeyRound },
  { slug: 'settings', label: '外观与系统设置', icon: Settings },
] as const;

export function AdminLayout({ adminBasePath }: { adminBasePath: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [data, setData] = useState<AdminAllPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [resolvedDark, setResolvedDark] = useState(false);

  // React Router changes the navigate callback between tabs. Fetch once on
  // entry, then only on explicit refresh so a late read cannot replace a draft.
  const initialRequested = useRef(false);
  const refresh = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.getAdminAll();
      if (!res?.setting || !Array.isArray(res.tools)) throw new Error('服务返回了无效的后台数据');
      setLoadError('');
      setData(res);
      if (res.setting?.adminPath) {
        setCachedAdminPath(res.setting.adminPath);
      }
      const mode = getSavedThemeMode(res.setting?.defaultTheme || 'system');
      const preset = getSavedPreset(res.setting?.themePreset || 'classic');
      setResolvedDark(applyThemeAttributes(mode, preset) === 'dark');
    } catch (err) {
      if ((err as { status?: number }).status !== 401) {
        setLoadError((err as Error).message || '加载后台数据失败');
        return;
      }
      toast.error('登录已过期，请重新登录');
      navigate('/login', { replace: true, state: { returnTo: window.location.pathname + window.location.hash } });
    } finally {
      setLoading(false);
    }
  }, [navigate, toast]);

  useEffect(() => {
    if (!isAuthenticated()) {
      navigate('/login', { replace: true, state: { returnTo: window.location.pathname + window.location.hash } });
      return;
    }
    if (!initialRequested.current) {
      initialRequested.current = true;
      void refresh();
    }
  }, [navigate, refresh]);

  const toggleTheme = () => {
    const next: ThemeMode = resolvedDark ? 'light' : 'dark';
    saveThemeMode(next);
    const preset = getSavedPreset(data?.setting?.themePreset || 'classic');
    setResolvedDark(applyThemeAttributes(next, preset) === 'dark');
  };

  const handleLogout = () => {
    setAuthToken(null);
    navigate('/');
  };

  return (
    <AdminContext.Provider value={{ data, loading, refresh, adminBasePath }}>
      <div className="min-h-screen flex flex-col bg-[var(--vn-bg)] text-[var(--vn-fg)]">
        <header className="sticky top-0 z-30 h-15 border-b border-[var(--vn-border)] bg-[var(--vn-surface)]/90 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="shrink-0 h-8 w-8 rounded-[var(--vn-radius-sm)] bg-[var(--vn-accent)] text-[var(--vn-accent-fg)] flex items-center justify-center">
              <Compass className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="truncate vn-display text-sm font-semibold leading-none">
                {data?.setting?.title || 'Van Nav'} 控制台
              </div>
              <div className="truncate text-[11px] text-[var(--vn-fg-subtle)] mt-0.5 vn-mono">
                {adminBasePath} · rev #{data?.syncState?.revision ?? 1}
              </div>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-2">
            <Button size="icon" variant="ghost" onClick={toggleTheme} aria-label="切换明暗主题">
              {resolvedDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Link
              to="/" aria-label="返回首页"
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-[var(--vn-radius-sm)] border border-[var(--vn-border)] bg-[var(--vn-surface)] hover:bg-[var(--vn-surface-hover)]"
            >
              <Home className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">返回首页</span>
            </Link>
            <Button size="sm" variant="ghost" onClick={handleLogout} aria-label="退出">
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">退出</span>
            </Button>
          </div>
        </header>

        <div className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 flex flex-col md:flex-row gap-6">
          <nav className="md:w-56 shrink-0">
            <div className="vn-surface p-2 md:sticky md:top-20">
              <div className="flex md:flex-col gap-1 overflow-x-auto">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.slug}
                      to={`${adminBasePath}/${item.slug}`}
                      data-testid={`admin-nav-${item.slug}`}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-2.5 px-3 py-2 text-sm rounded-[var(--vn-radius-sm)] whitespace-nowrap transition-colors',
                          isActive
                            ? 'bg-[var(--vn-accent-soft)] text-[var(--vn-accent)] font-medium'
                            : 'text-[var(--vn-fg-muted)] hover:text-[var(--vn-fg)] hover:bg-[var(--vn-bg-subtle)]',
                        )
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
              <div className="mt-2 pt-2 border-t border-[var(--vn-border)]">
                <ChromeStoreLink className="w-full rounded-[var(--vn-radius-sm)] px-3 py-2 text-sm text-[var(--vn-accent)] hover:bg-[var(--vn-accent-soft)]">
                  <Puzzle className="size-4 mr-1 shrink-0" aria-hidden="true" />
                  安装 Chrome 扩展
                </ChromeStoreLink>
              </div>
            </div>
          </nav>

          <main className="flex-1 min-w-0 space-y-4">
            {data && <ReleaseNotice settings={location.pathname.endsWith('/settings')} />}
            {data?.isDefaultPassword && (
              <div
                data-testid="default-password-banner"
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-[var(--vn-radius-md)] border border-[var(--vn-warning)]/40 bg-[var(--vn-warning)]/10 text-xs text-[var(--vn-fg)]"
              >
                <span className="inline-flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-[var(--vn-warning)] shrink-0" />
                  <span>正在使用默认管理员密码<span className="hidden sm:inline">，请尽快修改</span></span>
                </span>
                <Link
                  to={`${adminBasePath}/settings#account-security`}
                  className="font-medium text-[var(--vn-accent)] hover:underline shrink-0"
                >
                  立即修改 →
                </Link>
              </div>
            )}
            {loadError && (
              <div className="vn-surface p-4 space-y-2" role="alert">
                <p className="break-words">后台数据加载失败 · {loadError}</p>
                <Button variant="outline" loading={loading} onClick={refresh}>重新加载</Button>
              </div>
            )}
            {data ? <Outlet /> : loading && <p role="status">加载中…</p>}
          </main>
        </div>
      </div>
    </AdminContext.Provider>
  );
}
