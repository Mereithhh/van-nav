import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, Download, Save, ShieldAlert, Upload } from 'lucide-react';
import {
  buildCatelogTree,
  flattenCatelogTree,
  type IconMode,
  type Setting,
  type SiteBackup,
  type SiteConfig,
  type ThemeMode,
} from '@van-nav/contracts';
import { Button, Field, Input, Select, Switch, Textarea, cn } from '@van-nav/ui';
import { api, getCachedAdminPath } from '../../../lib/api.ts';
import { DESIGN_PRESETS } from '../../../lib/presets.ts';
import { applyThemeAttributes, clearPresetOverride, getSavedThemeMode } from '../../../lib/theme.ts';
import { useToast } from '../../../lib/toast.tsx';
import { useAdminData } from '../AdminLayout.tsx';

export function SettingsTab() {
  const { data, refresh } = useAdminData();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [setting, setSetting] = useState<Setting | null>(null);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>({ id: 1, noImageMode: false, compactMode: false });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);
  const [saving, setSaving] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const keepSettingsDraft = useRef(false);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    if (!keepSettingsDraft.current) {
      if (data?.setting) setSetting(data.setting);
      if (data?.siteConfig) setSiteConfig(data.siteConfig);
    }
    keepSettingsDraft.current = false;
    if (data?.user?.name) setUsername(data.user.name);
  }, [data]);

  const flatCats = useMemo(
    () => flattenCatelogTree(buildCatelogTree(data?.catelogs ?? [])),
    [data?.catelogs],
  );

  useEffect(() => {
    if (setting && location.hash === '#account-security') {
      document.getElementById('account-security')?.scrollIntoView();
    }
  }, [location.key, location.hash, !!setting]);

  if (!setting) return null;

  const hasChanges = JSON.stringify(setting) !== JSON.stringify(data?.setting) ||
    JSON.stringify(siteConfig) !== JSON.stringify(data?.siteConfig);

  const refreshSettings = async () => {
    keepSettingsDraft.current = false;
    await refresh();
    const path = getCachedAdminPath();
    if (path !== data?.setting?.adminPath) navigate(`${path}/settings`, { replace: true });
  };

  const updateField = <K extends keyof Setting>(key: K, val: Setting[K]) => {
    setSetting((prev) => (prev ? { ...prev, [key]: val } : prev));
  };

  const previewPreset = (presetId: string) => {
    updateField('themePreset', presetId);
    applyThemeAttributes(getSavedThemeMode(setting.defaultTheme), presetId);
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    let savedSetting = false;
    try {
      setSaving(true);
      await api.updateSetting(setting);
      savedSetting = true;
      await api.updateSiteConfig(siteConfig);
      // Clear local preview override so the newly saved site default applies consistently on Home & Admin
      clearPresetOverride();
      applyThemeAttributes(getSavedThemeMode(setting.defaultTheme), setting.themePreset);
      toast.success('站点外观与系统设置已保存');

      await refreshSettings();
    } catch (err) {
      if (savedSetting) {
        toast.error('站点设置已保存，显示配置保存失败，请重试');
      } else {
        toast.error((err as Error).message || '保存设置失败');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleExportBackup = async () => {
    try {
      setBackingUp(true);
      const snapshot = await api.exportBackup(true);
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `van-nav-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(
        `整站备份已下载（${snapshot.catelogs.length} 分类 · ${snapshot.tools.length} 书签 · ${snapshot.imgs.length} 缓存图标）`,
      );
    } catch (err) {
      toast.error((err as Error).message || '导出整站备份失败');
    } finally {
      setBackingUp(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const raw = JSON.parse(text) as SiteBackup | { data?: SiteBackup };
      const snapshot: SiteBackup =
        raw && typeof raw === 'object' && 'data' in raw && raw.data ? raw.data : (raw as SiteBackup);
      if (snapshot?.version !== 1 || !snapshot.setting || !snapshot.siteConfig ||
          !Array.isArray(snapshot.catelogs) || !Array.isArray(snapshot.tools) ||
          !Array.isArray(snapshot.searchEngines)) {
        toast.error('备份文件不完整或版本不支持，请选择整站导出的 JSON 文件');
        return;
      }
      if (
        !window.confirm(
          `确认覆盖当前站点？分类 ${data?.catelogs.length} → ${snapshot.catelogs.length}，书签 ${data?.tools.length} → ${snapshot.tools.length}。同时替换搜索引擎与站点设置（管理员账号与 API Token 会保留）。`,
        )
      ) {
        return;
      }
      setRestoring(true);
      const res = await api.restoreBackup(snapshot);
      toast.success(
        `整站还原完成：${res.catelogs} 分类 · ${res.tools} 书签 · ${res.searchEngines} 搜索引擎 · ${res.imgs} 图标`,
      );
      await refreshSettings();
    } catch (err) {
      toast.error((err as Error).message || '还原备份失败');
    } finally {
      setRestoring(false);
    }
  };

  const handleUpdateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      toast.error('请填写新用户名和新密码');
      return;
    }
    try {
      setSavingAccount(true);
      await api.updateUser({
        id: data?.user?.id || 1,
        name: username.trim(),
        password,
      });
      setPassword('');
      keepSettingsDraft.current = true;
      toast.success('管理员账号密码已更新');
      await refresh();
    } catch (err) {
      toast.error((err as Error).message || '更新账号失败');
    } finally {
      setSavingAccount(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="vn-display text-lg font-semibold">外观、设计语言与系统设置</h2>
          <p className="text-xs text-[var(--vn-fg-muted)]">
            统一定制设计预设、PC 端网格列数、图标加载策略、自定义管理后台路径、短链及页内嵌入开关
          </p>
        </div>
        <Button
          type="submit"
          form="settings-main-form"
          variant="primary"
          loading={saving}
          data-testid="save-settings-btn"
        >
          <Save className="h-4 w-4" />
          保存全部设置
        </Button>
      </div>

      <form id="settings-main-form" onSubmit={handleSaveAll} className="space-y-6">
        {/* 1. Theme System Presets */}
        <section className="vn-surface p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold">主题系统（默认：经典主题 Classic）</h3>
            <p className="text-xs text-[var(--vn-fg-muted)]">
              切换主题可同时变更页面布局（顶部横栏 / 左侧目录树）与配色风格；保存后前后台与全站访客立即生效
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
            {DESIGN_PRESETS.map((p) => {
              const active = setting.themePreset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  data-testid={`preset-card-${p.id}`}
                  onClick={() => previewPreset(p.id)}
                  className={cn(
                    'text-left p-3.5 rounded-[var(--vn-radius-md)] border transition-all cursor-pointer space-y-2',
                    active
                      ? 'border-[var(--vn-accent)] bg-[var(--vn-accent-soft)]/50 shadow-[var(--vn-shadow-sm)]'
                      : 'border-[var(--vn-border)] bg-[var(--vn-surface)] hover:border-[var(--vn-border-strong)]',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold truncate">{p.name}</span>
                    {active && <Check className="h-4 w-4 text-[var(--vn-accent)] shrink-0" />}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="px-1.5 py-0.5 rounded bg-[var(--vn-bg-subtle)] text-[var(--vn-fg-muted)]">
                      {p.layout === 'topnav' ? '顶部横栏' : '左侧目录树'}
                    </span>
                    <span className="text-[var(--vn-fg-subtle)] truncate">{p.tagline}</span>
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    {[p.preview.lightBg, p.preview.lightAccent, p.preview.darkBg, p.preview.darkAccent].map(
                      (sw, idx) => (
                        <span
                          key={idx}
                          className="h-4 w-4 rounded-full border border-[var(--vn-border-strong)]"
                          style={{ backgroundColor: sw }}
                        />
                      ),
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Layout, Columns & Icon Mode */}
        <section className="vn-surface p-5 space-y-4">
          <h3 className="text-sm font-semibold">布局、列数与图标模式</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Field label="PC 端卡片列数" hint="自定义桌面端网格列数">
              <Select
                data-testid="setting-grid-columns"
                value={String(setting.gridColumns ?? 0)}
                onChange={(e) => updateField('gridColumns', Number(e.target.value))}
              >
                <option value="0">自动响应式（推荐）</option>
                <option value="3">固定 3 列</option>
                <option value="4">固定 4 列</option>
                <option value="5">固定 5 列</option>
                <option value="6">固定 6 列</option>
              </Select>
            </Field>

            <Field label="图标加载模式" hint="按需减少服务器带宽占用">
              <Select
                data-testid="setting-icon-mode"
                value={setting.iconMode || 'cached'}
                onChange={(e) => updateField('iconMode', e.target.value as IconMode)}
              >
                <option value="cached">服务端缓存（/api/img）</option>
                <option value="direct">直链 / 第三方图标源</option>
                <option value="none">无图标极简模式</option>
              </Select>
            </Field>

            <Field label="默认明暗主题">
              <Select
                value={setting.defaultTheme || 'system'}
                onChange={(e) => updateField('defaultTheme', e.target.value as ThemeMode)}
              >
                <option value="system">跟随系统</option>
                <option value="light">浅色模式</option>
                <option value="dark">暗色模式</option>
              </Select>
            </Field>

            <Field label="第三方图标回退模板" hint="支持 {host} 占位符">
              <Input
                value={setting.faviconFallback || ''}
                onChange={(e) => updateField('faviconFallback', e.target.value)}
                placeholder="letter 或 https://icon.horse/icon/{host}"
              />
            </Field>

            <Field label="主页默认展示分类" hint="打开首页默认选中该分类">
              <Select
                value={String(setting.defaultCatelogId ?? 0)}
                onChange={(e) => updateField('defaultCatelogId', Number(e.target.value))}
              >
                <option value="0">全部工具（默认）</option>
                {flatCats.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {'— '.repeat(c.depth)}
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="主页内容宽度" hint="调整大屏两侧留白">
              <Select
                value={setting.layoutWidth || 'normal'}
                onChange={(e) =>
                  updateField('layoutWidth', e.target.value as 'normal' | 'wide' | 'full')
                }
              >
                <option value="normal">标准居中（1440px）</option>
                <option value="wide">宽屏沉浸（1720px）</option>
                <option value="full">铺满全宽（100%）</option>
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="flex items-center justify-between p-3 rounded-[var(--vn-radius-sm)] bg-[var(--vn-bg-subtle)]">
              <div>
                <div className="text-sm font-medium">精简紧凑模式</div>
                <div className="text-xs text-[var(--vn-fg-muted)]">缩小卡片内边距，单屏展示更多工具</div>
              </div>
              <Switch
                checked={siteConfig.compactMode}
                onCheckedChange={(v) => setSiteConfig((p) => ({ ...p, compactMode: v }))}
              />
            </div>
            <div className="flex items-center justify-between p-3 rounded-[var(--vn-radius-sm)] bg-[var(--vn-bg-subtle)]">
              <div>
                <div className="text-sm font-medium">全局无图模式（旧开关兼容）</div>
                <div className="text-xs text-[var(--vn-fg-muted)]">强制隐藏全部卡片图标</div>
              </div>
              <Switch
                checked={siteConfig.noImageMode}
                onCheckedChange={(v) => setSiteConfig((p) => ({ ...p, noImageMode: v }))}
              />
            </div>
          </div>
        </section>

        {/* 3. Routing, Security & Capabilities (#71, #30, #73) */}
        <section className="vn-surface p-5 space-y-4">
          <h3 className="text-sm font-semibold">站点信息、安全路径与高级能力</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="站点标题">
              <Input
                value={setting.title}
                onChange={(e) => updateField('title', e.target.value)}
              />
            </Field>
            <Field label="自定义管理后台路径" hint="修改后 /admin 将返回 404">
              <Input
                data-testid="setting-admin-path"
                value={setting.adminPath ?? '/admin'}
                onChange={(e) => updateField('adminPath', e.target.value)}
                placeholder="/admin"
              />
            </Field>
            <Field label="Favicon 地址">
              <Input
                value={setting.favicon}
                onChange={(e) => updateField('favicon', e.target.value)}
              />
            </Field>
            <Field label="备案号 / 底部文案">
              <Input
                value={setting.govRecord}
                onChange={(e) => updateField('govRecord', e.target.value)}
              />
            </Field>
          </div>

          {setting.adminPath && setting.adminPath !== '/admin' && (
            <div className="flex items-center gap-2 p-3 rounded-[var(--vn-radius-sm)] bg-[var(--vn-warning-soft)] text-[var(--vn-warning)] text-xs">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                已启用自定义后台路径 <code className="vn-mono font-semibold">{setting.adminPath}</code>，保存后旧地址{' '}
                <code className="vn-mono">/admin</code> 将返回 404，请牢记新路径（或通过 <code className="vn-mono">/login</code> 自动跳转）。
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(
              [
                ['enableShortlink', '启用自定义短链 (/s/:slug)', '允许通过短链快速 302 跳转'],
                ['enableIframeEmbed', '启用页内 iframe 嵌入', '卡片悬停支持页内预览，带安全头降级'],
                ['privateMode', '全站隐私模式', '未登录访问首页自动跳转登录页'],
                ['jumpTargetBlank', '默认新标签打开', '工具打开方式为默认时生效'],
                ['enableSearchEngine', '显示外部搜索引擎', '首页搜索时展示搜索引擎直达'],
                ['hideAdmin', '隐藏首页后台入口', '首页右上角隐藏登录/后台按钮'],
                ['hideToggleJumpTarget', '隐藏顶部跳转切换按钮', '首页顶部隐藏新标签/当前页切换'],
                ['hideGithub', '隐藏页脚 GitHub 链接', '保持更纯净的个人主页'],
                ['hideThemeSwitch', '隐藏明暗切换按钮', '固定使用站点默认主题'],
              ] as const
            ).map(([key, label, sub]) => (
              <div
                key={key}
                className="flex items-center justify-between gap-2 p-3 rounded-[var(--vn-radius-sm)] bg-[var(--vn-bg-subtle)]"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--vn-fg)]">{label}</div>
                  <div className="text-[11px] text-[var(--vn-fg-muted)]">{sub}</div>
                </div>
                <Switch
                  checked={Boolean(setting[key])}
                  onCheckedChange={(v) => updateField(key, v)}
                />
              </div>
            ))}
          </div>
        </section>

        {/* 4. Custom CSS / Header / Footer */}
        <section className="vn-surface p-5 space-y-4">
          <h3 className="text-sm font-semibold">自定义注入（CSS / 公告 / 页脚）</h3>
          <Field label="自定义 CSS">
            <Textarea
              value={setting.customCSS}
              onChange={(e) => updateField('customCSS', e.target.value)}
              placeholder=":root { --vn-radius-md: 16px; }"
              className="vn-mono text-xs"
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="顶部公告 HTML">
              <Textarea
                value={setting.customHeader}
                onChange={(e) => updateField('customHeader', e.target.value)}
                rows={2}
              />
            </Field>
            <Field label="底部自定义 HTML">
              <Textarea
                value={setting.customFooter}
                onChange={(e) => updateField('customFooter', e.target.value)}
                rows={2}
              />
            </Field>
          </div>
        </section>
        {hasChanges && (
          <div className="sticky bottom-3 z-10 vn-surface shadow-[var(--vn-shadow-md)] p-3 flex flex-wrap gap-2 items-center justify-between">
            <span className="text-xs text-[var(--vn-fg-muted)]">有未保存的设置</span>
            <Button type="submit" variant="primary" loading={saving}>保存更改</Button>
          </div>
        )}
      </form>

      {/* 5. Full Site Backup & Restore */}
      <section className="vn-surface p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">整站数据备份与还原</h3>
            <p className="text-xs text-[var(--vn-fg-muted)] mt-0.5">
              一键导出包含站点设置、多级分类、全部书签、搜索引擎及本地图标缓存的完整 JSON 快照；还原时保留当前管理员账号与 API Token。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={backingUp}
              onClick={handleExportBackup}
              data-testid="export-backup-btn"
            >
              <Download className="h-3.5 w-3.5" />
              导出整站备份
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={restoring}
              onClick={() => restoreInputRef.current?.click()}
              data-testid="restore-backup-btn"
            >
              <Upload className="h-3.5 w-3.5" />
              从备份还原
            </Button>
            <input
              ref={restoreInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleRestoreFile}
            />
          </div>
        </div>
      </section>

      {/* 6. Account password update */}
      <form id="account-security" onSubmit={handleUpdateAccount} className="scroll-mt-20 vn-surface p-5 space-y-4">
        <h3 className="text-sm font-semibold">管理员账号与密码</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <Field label="管理员用户名">
            <Input autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
          </Field>
          <Field label="新密码">
            <Input
              type="password" autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="输入新密码"
              required
            />
          </Field>
          <Button type="submit" variant="outline" loading={savingAccount}>
            更新管理员凭据
          </Button>
        </div>
      </form>
    </div>
  );
}
