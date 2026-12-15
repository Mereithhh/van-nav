import { Component, useEffect, useState, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@van-nav/ui';
import { api } from '../lib/api.ts';

export const version = import.meta.env.VITE_VAN_NAV_VERSION as string;
export const revisionEvent = 'van-nav:revision';

// A tab can outlive the hashed chunks from a previous installation.
export class ChunkBoundary extends Component<{children: ReactNode}, {failed: boolean}> {
  state = { failed: false };
  static getDerivedStateFromError(error: Error) {
    if (!/dynamically imported module|module script|loading chunk|css preload|importing a module/i.test(error.message)) throw error;
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="min-h-screen grid place-content-center gap-4 p-6">
      <h1 className="text-lg font-semibold">页面资源已更新或暂时无法加载</h1>
      <Button onClick={() => location.reload()}>重新载入当前页</Button>
    </main>;
  }
}

export function LiveUpdates() {
  const [next, setNext] = useState('');
  const [later, setLater] = useState('');
  useEffect(() => {
    let pending = false;
    let disposed = false;
    let last = 0;
    async function check() {
      if (document.hidden || pending || Date.now() - last < 3000) return;
      last = Date.now();
      pending = true;
      try {
        const data = await api.request<{version: string; revision?: number}>('/api/version', {
          cache: 'no-store', signal: AbortSignal.timeout(8000),
        });
        if (disposed || !/^\d+\.\d+\.\d+$/.test(data.version)) return;
        setNext(data.version !== version ? data.version : '');
        if (data.version === version) {
          window.dispatchEvent(new CustomEvent(revisionEvent, { detail: data.revision }));
        }
      } catch {
        // Offline or in the middle of a rollout. Keep the current page intact.
      } finally {
        pending = false;
      }
    }
    const timer = window.setInterval(check, 45000);
    window.addEventListener('focus', check);
    window.addEventListener('online', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', check);
      window.removeEventListener('online', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  if (!next || later === next) return null;
  return (
    <aside role="status" data-testid="deployment-ready" className="vn-surface fixed z-50 inset-x-3 bottom-4 mx-auto w-fit max-w-[calc(100%-1.5rem)] shadow-lg p-3 flex flex-wrap gap-3 items-center">
      <div className="text-xs">
        <strong className="text-sm">本站已更新至 v{next}</strong>
        <p className="text-[var(--vn-fg-muted)] mt-1">刷新将载入新版，请先保存正在编辑的内容。</p>
      </div>
      <div className="flex gap-1 ml-auto">
        <Button size="sm" variant="ghost" onClick={() => setLater(next)}>稍后</Button>
        <Button size="sm" onClick={() => location.reload()}><RefreshCw className="size-3.5" />刷新使用</Button>
      </div>
    </aside>
  );
}
