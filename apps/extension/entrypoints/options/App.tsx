import { connectAndSave, pairingMessage, parsePairing } from '../../lib/pairing.ts';
import { ExtensionUpdate } from '../../lib/ExtensionUpdate.tsx';
import { manualSync } from '../../lib/manualSync.ts';
import { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardPaste, Compass, Plug, RefreshCw, CircleAlert } from 'lucide-react';
import type { ConflictPolicy, SyncDirection, ThemeMode } from '@van-nav/contracts';
import { Button, Field, Input, Select, Switch, Textarea, cn } from '@van-nav/ui';
import {
  applyExtensionTheme,
  getExtensionConfig,
  saveExtensionConfig,
  type ExtensionConfig,
} from '../../lib/storage.ts';

export default function App() {
  const [cfg, setCfg] = useState<ExtensionConfig | null>(null);
  const [pairingJson, setPairingJson] = useState('');
  const [autoSyncActive, setAutoSyncActive] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    getExtensionConfig().then((loaded) => {
      setCfg(loaded);
      setAutoSyncActive(loaded.syncEnabled);
      applyExtensionTheme(loaded.themeMode, loaded.themePreset);
    });
  }, []);

  // Chrome reuses an existing options tab. Reflect first-run pairing in an
  // untouched tab without replacing an address or JSON the user is editing.
  useEffect(() => {
    if (!cfg || cfg.baseUrl || cfg.token || pairingJson || testing || syncing) return;
    const refresh = (changes: Record<string, { newValue?: unknown }>) => {
      const value = changes.vn_ext_config?.newValue as ExtensionConfig | undefined;
      if (!value?.baseUrl || !value.token) return;
      setCfg((current) => current && !current.baseUrl && !current.token
        ? { ...current, baseUrl: value.baseUrl, token: value.token } : current);
    };
    browser.storage.onChanged.addListener(refresh);
    return () => browser.storage.onChanged.removeListener(refresh);
  }, [cfg, pairingJson, testing, syncing]);

  useEffect(() => {
    if (notice) document.querySelector('[role="status"]')?.scrollIntoView({ block: 'nearest' });
  }, [notice]);

  if (!cfg) return null;

  const update = <K extends keyof ExtensionConfig>(key: K, val: ExtensionConfig[K]) => {
    setCfg((prev) => (prev ? { ...prev, [key]: val } : prev));
  };

  const applyPairingJson = () => {
    try {
      const pair = parsePairing(pairingJson);
      const changedSite = cfg.baseUrl !== pair.baseUrl;
      setCfg({ ...cfg, ...pair, syncEnabled: !changedSite && cfg.syncEnabled });
      setPairingJson('');
      setNotice({ ok: true, text: '已解析配对配置，请确认地址后点击「保存并测试连接」' });
    } catch (err) {
      setNotice({ ok: false, text: pairingMessage(err) });
    }
  };

  const connect = async () => {
    const { saved, all } = await connectAndSave(cfg);
    setCfg(saved);
    setAutoSyncActive(saved.syncEnabled);
    applyExtensionTheme(saved.themeMode, saved.themePreset);
    return all;
  };

  const handleSaveAndTest = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setTesting(true);
      setNotice(null);
      const all = await connect();
      setNotice({
        ok: true,
        text: `连接成功，设置已保存 · ${all.setting?.title || 'Van Nav'} · ${all.catelogs?.length ?? 0} 个分类 · ${all.tools?.length ?? 0} 条书签`,
      });
    } catch (err) {
      setNotice({ ok: false, text: '未保存。' + pairingMessage(err) });
    } finally {
      setTesting(false);
    }
  };

  const handleSyncNow = async () => {
    try {
      setSyncing(true);
      try {
        await connect();
      } catch (err) {
        setNotice({ ok: false, text: '未保存。' + pairingMessage(err) });
        return;
      }
      const result = await manualSync();
      if (!result) return;
      setCfg(await getExtensionConfig());
      setNotice({
        ok: true,
        text: `同步成功 (rev #${result.revision})：${result.summaryText}`,
      });
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-[var(--vn-radius-md)] bg-[var(--vn-accent)] text-[var(--vn-accent-fg)] flex items-center justify-center">
          <Compass className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-semibold">Van Nav 扩展设置</h1>
          <p className="text-xs text-[var(--vn-fg-muted)]">
            连接自己的导航站，选择要同步的书签文件夹。
          </p>
        </div>
      </div>

      <ExtensionUpdate busy={testing || syncing} />
      {import.meta.env.CHROME && (
        <p className="text-xs text-[var(--vn-fg-muted)]">
          想在打开新标签页时看到书签？安装独立的
          <a className="text-[var(--vn-accent)] underline mx-1" target="_blank" rel="noreferrer"
            href="https://github.com/Mereithhh/van-nav/blob/master/docs/newtab.md">Van Nav 新标签页</a>
          即可，原有同步设置会保留。
        </p>
      )}
      {notice && (
        <div
          role="status"
          data-testid="ext-options-notice"
          className={cn(
            'p-3.5 rounded-[var(--vn-radius-md)] text-sm flex items-center gap-2',
            notice.ok
              ? 'bg-[var(--vn-success-soft)] text-[var(--vn-success)]'
              : 'bg-[var(--vn-danger-soft)] text-[var(--vn-danger)]',
          )}
        >
          {notice.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <CircleAlert className="h-4 w-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* 1-Click Pairing Box */}
      <section className="vn-surface p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex-1 min-w-48">
            <h2 className="text-sm font-semibold">一键配对（推荐）</h2>
            <p className="text-xs text-[var(--vn-fg-muted)]">
              从「书签导入与同步」复制配对 JSON，粘贴后点击「解析填入」。
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={applyPairingJson} disabled={testing || syncing || !pairingJson.trim()}>
            <ClipboardPaste className="h-3.5 w-3.5" />
            解析填入
          </Button>
        </div>
        <Textarea
          aria-label="扩展配对 JSON"
          spellCheck={false}
          autoComplete="off"
          disabled={syncing || testing}
          value={pairingJson}
          onChange={(e) => { setPairingJson(e.target.value); setNotice(null); }}
          placeholder='{"baseUrl": "https://nav.example.com", "token": "eyJhbGciOi..."}'
          rows={3}
          className="font-mono text-xs"
        />
      </section>

      <form onSubmit={handleSaveAndTest}>
        <fieldset disabled={testing || syncing || !!pairingJson.trim()} className="min-w-0 space-y-6">
          {pairingJson.trim() && (
            <p className="text-sm text-[var(--vn-fg-muted)]">请先点击「解析填入」，或清空上方 JSON 后手动填写。</p>
          )}
          <section className="vn-surface p-5 space-y-4">
            <h2 className="text-sm font-semibold">服务连接配置</h2>
            <p className="text-xs text-[var(--vn-fg-muted)]">
              令牌保存在本机。收藏的网址、标题和同步文件夹中的书签会发送到下方实例，访客可能看到它们。右键收藏链接时，选中的文字可用作标题。
              <a className="underline" href="https://github.com/Mereithhh/van-nav/blob/master/docs/extension-privacy.md" target="_blank" rel="noreferrer">隐私政策</a>
            </p>
            <Field label="Van Nav 服务地址 (BaseURL) *" hint="例如 https://nav.example.com（请使用可信的 HTTPS 服务）">
              <Input
                data-testid="ext-input-baseurl"
                value={cfg.baseUrl}
                onChange={(e) => {
                  setCfg({ ...cfg, baseUrl: e.target.value, token: '', syncEnabled: false });
                  setNotice(cfg.token ? { ok: true, text: '服务地址已更改，请重新填写令牌并确认同步设置。' } : null);
                }}
                placeholder="https://nav.example.com"
                required
              />
            </Field>
            <Field label="API Token *" hint="在 Van Nav 后台「API Token / MCP」页创建">
              <Input
                data-testid="ext-input-token"
                type="password"
                value={cfg.token}
                onChange={(e) => update('token', e.target.value)}
                placeholder="粘贴 API Token"
                required
              />
            </Field>
          </section>

          <section className="vn-surface p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold">自动同步</h2>
                <p className="text-xs text-[var(--vn-fg-muted)]">
                  关闭后仍可手动同步。首次同步前，请在弹窗中预览变更。
                </p>
              </div>
              <Switch
                checked={cfg.syncEnabled}
                onCheckedChange={(v) => update('syncEnabled', v)}
                aria-label="启用自动同步"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="同步方向">
                <Select
                  value={cfg.syncDirection}
                  onChange={(e) => update('syncDirection', e.target.value as SyncDirection)}
                >
                  <option value="bidirectional">双向增量同步（推荐）</option>
                  <option value="push_only">仅推送（浏览器 → Van Nav）</option>
                  <option value="pull_only">仅拉取（Van Nav → 浏览器）</option>
                </Select>
              </Field>

              <Field label="冲突解决策略">
                <Select
                  value={cfg.conflictPolicy}
                  onChange={(e) => update('conflictPolicy', e.target.value as ConflictPolicy)}
                >
                  <option value="newest_wins">最新修改优先（推荐）</option>
                  <option value="server_wins">服务端优先</option>
                  <option value="client_wins">当前浏览器优先</option>
                  <option value="merge">合并标签优先</option>
                </Select>
              </Field>

              <Field label="浏览器书签同步目录名" hint="位于书签栏下。更换目录会重新匹配书签，建议先预览变更。">
                <Input
                  aria-label="浏览器书签同步目录名"
                  value={cfg.syncRootFolderName}
                  onChange={(e) => update('syncRootFolderName', e.target.value)}
                />
              </Field>

              <Field label="定时后台同步间隔（分钟）" hint="0 表示仅手动/变更触发">
                <Input
                  type="number"
                  min={0}
                  max={1440}
                  value={cfg.syncIntervalMinutes}
                  onChange={(e) => update('syncIntervalMinutes', Number(e.target.value))}
                />
              </Field>
            </div>
          </section>

          <section className="vn-surface p-5 space-y-4">
            <h2 className="text-sm font-semibold">扩展外观</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="设计预设">
                <Select
                  value={cfg.themePreset}
                  onChange={(e) => update('themePreset', e.target.value)}
                >
                  <option value="classic">经典主题 (Classic)</option>
                  <option value="studio">Studio Precision</option>
                  <option value="editorial">Warm Editorial</option>
                  <option value="glass">Spatial Glass</option>
                  <option value="terminal">Mission Terminal</option>
                </Select>
              </Field>
              <Field label="明暗模式">
                <Select
                  value={cfg.themeMode}
                  onChange={(e) => update('themeMode', e.target.value as ThemeMode)}
                >
                  <option value="system">跟随系统</option>
                  <option value="light">浅色</option>
                  <option value="dark">暗色</option>
                </Select>
              </Field>
            </div>
          </section>

          <div className="sticky bottom-0 bg-[var(--vn-bg)] border-t border-[var(--vn-border)] py-3 flex flex-wrap items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              loading={syncing}
              disabled={testing}
              onClick={handleSyncNow}
            >
              <RefreshCw className="h-4 w-4" />
              保存并同步一次
            </Button>
            <div className="flex items-center gap-2">
              {autoSyncActive && !cfg.syncEnabled && (
                <Button
                  type="button"
                  disabled={testing || syncing}
                  onClick={async () => {
                    try {
                      await saveExtensionConfig({ syncEnabled: false });
                      setAutoSyncActive(false);
                      setNotice({ ok: true, text: '自动同步已关闭，其他改动尚未保存。' });
                    } catch (err) {
                      setNotice({ ok: false, text: (err as Error).message });
                    }
                  }}
                >
                  仅关闭自动同步
                </Button>
              )}
              <Button
                type="submit"
                variant="primary"
                loading={testing}
                disabled={syncing}
                data-testid="ext-save-test-btn"
              >
                <Plug className="h-4 w-4" />
                保存并测试连接
              </Button>
            </div>
          </div>
        </fieldset>
      </form>
    </div>
  );
}
