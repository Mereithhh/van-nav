import { useEffect, useState } from 'react';
import { ArrowUpCircle, ExternalLink, RefreshCw } from 'lucide-react';
import { Button } from '@van-nav/ui';
import { api } from '../lib/api.ts';
import { version } from './LiveUpdates.tsx';

type Release = { current: string; latest?: string; available?: boolean; disabled?: boolean; canDeploy?: boolean };
const repo = 'https://github.com/Mereithhh/van-nav';
const dismissKey = 'vn_update_later';

export function ReleaseNotice({ settings }: { settings: boolean }) {
  const [info, setInfo] = useState<Release>();
  const [hidden, setHidden] = useState(() => {
    try { return sessionStorage.getItem(dismissKey); } catch { return null; }
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState('');
  const check = async (manual = false) => {
    setBusy(true);
    try {
      const data = await api.request<Release>('/api/admin/updates' + (manual ? '?manual=1' : ''), { cache: 'no-store' });
      setInfo(data);
      setMessage(data.disabled ? '已关闭在线检查' : data.available ? '' : '当前已是最新版');
      if (manual) setHidden(null);
    } catch (e) {
      setMessage((e as Error).message || '暂时无法检查更新');
    } finally { setBusy(false); }
  };
  useEffect(() => {
    void check();
    const timer = setInterval(() => { if (!document.hidden) void check(); }, 6 * 3600_000);
    return () => clearInterval(timer);
  }, []);
  const deploy = async () => {
    if (!info?.latest || !window.confirm(`确认升级至 v${info.latest}？请先保存修改并备份数据。部署期间服务可能短暂中断。`)) return;
    setBusy(true);
    try {
      await api.request('/api/admin/updates', { method: 'POST', body: JSON.stringify({version: info.latest}) });
      setSubmitted(info.latest);
      setMessage('');
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  };
  const available = info?.available && info.latest && info.current === version;
  if (!settings && (!available || hidden === info?.latest)) return null;
  return (
    <section aria-label="版本更新" className="vn-surface flex items-center gap-3 px-4 py-3 flex-wrap text-xs">
      <div className="flex-1 min-w-44">
        <div className="flex gap-2 items-center font-medium text-sm">
          <ArrowUpCircle className="size-4 text-[var(--vn-accent)]" />
          {available ? `发现新版本 v${info.latest}` : `Van Nav v${version}`}
        </div>
        <p className="text-[var(--vn-fg-muted)] mt-1" role="status">
          {submitted && submitted === info?.latest ? '升级请求已提交，站点更新后会提示刷新。' :
           message || (available ? `当前版本 v${version}，升级前请备份数据。` : busy ? '正在检查版本…' : '检查稳定版更新')}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {available && <>
          <a className="text-[var(--vn-accent)] inline-flex items-center gap-1" target="_blank" rel="noreferrer" href={`${repo}/releases/tag/v${info.latest}`}>更新说明 <ExternalLink className="size-3" /></a>
          {info.canDeploy ? <Button size="sm" loading={busy} disabled={submitted === info.latest} onClick={deploy}>立即升级</Button> :
            <a className="font-medium underline" target="_blank" rel="noreferrer" href={`${repo}/blob/master/docs/updates.md`}>升级指南</a>}
        </>}
        {settings ? <Button size="sm" variant="outline" disabled={info?.disabled} loading={busy} onClick={() => check(true)}><RefreshCw className="size-3.5" />检查更新</Button> :
          <Button size="sm" variant="ghost" onClick={() => { setHidden(info!.latest!); try { sessionStorage.setItem(dismissKey, info!.latest!); } catch { /* private session */ } }}>稍后提醒</Button>}
      </div>
    </section>
  );
}
