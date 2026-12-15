import { useEffect, useState } from 'react';
import { Button } from '@van-nav/ui';

export function ExtensionUpdate({ compact, busy }: { compact?: boolean; busy: boolean }) {
  const current = browser.runtime.getManifest().version;
  const [pending, setPending] = useState('');
  const [status, setStatus] = useState('');
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    const read = async () => {
      const data = await browser.storage.local.get('vn_pending_update');
      setPending(String(data.vn_pending_update || ''));
    };
    void read();
    const watch = (changes: Record<string, unknown>) => {
      if (changes.vn_pending_update) void read();
    };
    browser.storage.onChanged.addListener(watch);
    return () => browser.storage.onChanged.removeListener(watch);
  }, []);
  if (!import.meta.env.CHROME) return null;
  const installed = Boolean(browser.runtime.getManifest().update_url);
  const update = pending && pending !== current;
  if (compact && !update) return null;
  const check = async () => {
    setChecking(true);
    try {
      const result = await browser.runtime.requestUpdateCheck();
      if (result.status === 'update_available' && result.version) setPending(result.version);
      else setStatus(result.status === 'throttled' ? '检查过于频繁，请稍后再试' : '已是最新版');
    } catch { setStatus('检查失败，请稍后再试'); }
    finally { setChecking(false); }
  };
  return (
    <section className="vn-surface flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
      <div>
        <strong>{update ? `扩展 v${pending} 已就绪` : `扩展 v${current}`}</strong>
        <div className="mt-1 text-[var(--vn-fg-muted)]">{update ? '请先保存修改，重新加载后生效。' : status || (installed ? '由 Chrome 自动更新' : '本地安装版需手动替换文件')}</div>
      </div>
      {update ? <Button size="sm" disabled={busy} onClick={() => {
        if (confirm('重新加载扩展会关闭窗口，未保存的修改将丢失。确认更新？')) browser.runtime.reload();
      }}>立即更新</Button> : installed ?
        <Button size="sm" variant="outline" loading={checking} onClick={check}>检查更新</Button> :
        <a href="https://github.com/Mereithhh/van-nav/releases/latest" target="_blank" rel="noreferrer" className="underline">下载最新版</a>}
    </section>
  );
}
