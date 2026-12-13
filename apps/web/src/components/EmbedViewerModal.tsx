import { useEffect, useState } from 'react';
import { AlertTriangle, ExternalLink, RefreshCw } from 'lucide-react';
import type { EmbedCheckResult, Tool } from '@van-nav/contracts';
import { Button, Modal } from '@van-nav/ui';
import { api } from '../lib/api.ts';

export function EmbedViewerModal({
  target,
  onClose,
}: {
  target: { tool: Tool; url: string } | null;
  onClose: () => void;
}) {
  const [checking, setChecking] = useState(false);
  const [probe, setProbe] = useState<EmbedCheckResult | null>(null);
  const [forceLoad, setForceLoad] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!target) {
      setProbe(null);
      setForceLoad(false);
      return;
    }
    let cancelled = false;
    setChecking(true);
    setForceLoad(false);
    api
      .checkEmbeddable(target.url)
      .then((res) => {
        if (!cancelled) setProbe(res);
      })
      .catch(() => {
        if (!cancelled) setProbe({ url: target.url, embeddable: true });
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [target]);

  if (!target) return null;

  const blocked = probe && !probe.embeddable && !forceLoad;

  return (
    <Modal
      open={Boolean(target)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={target.tool.name}
      description={target.url}
      size="xl"
      footer={
        <div className="flex items-center justify-between w-full gap-2">
          <span className="text-xs text-[var(--vn-fg-subtle)] truncate">
            {probe?.reason || '若页面空白，说明目标站点限制了 iframe 嵌入'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setReloadKey((k) => k + 1)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              重载
            </Button>
            <a
              href={target.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-[var(--vn-radius-sm)] bg-[var(--vn-accent)] text-[var(--vn-accent-fg)] hover:bg-[var(--vn-accent-hover)]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              新标签打开
            </a>
          </div>
        </div>
      }
    >
      {checking ? (
        <div className="h-[64vh] flex items-center justify-center text-sm text-[var(--vn-fg-muted)]">
          正在检测目标站点嵌入策略…
        </div>
      ) : blocked ? (
        <div
          data-testid="embed-blocked-banner"
          className="h-[52vh] flex flex-col items-center justify-center text-center gap-4 px-6"
        >
          <div className="h-12 w-12 rounded-full bg-[var(--vn-warning-soft)] text-[var(--vn-warning)] flex items-center justify-center">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div className="space-y-1.5 max-w-md">
            <h4 className="text-base font-semibold text-[var(--vn-fg)]">
              目标站点禁止页内 iframe 嵌入
            </h4>
            <p className="text-xs text-[var(--vn-fg-muted)] leading-relaxed">
              {probe.reason || '目标站点通过安全响应头拒绝被第三方页面嵌入。'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={target.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 h-9 px-4 text-sm font-medium rounded-[var(--vn-radius-sm)] bg-[var(--vn-accent)] text-[var(--vn-accent-fg)] hover:bg-[var(--vn-accent-hover)]"
            >
              <ExternalLink className="h-4 w-4" />
              在新标签页打开
            </a>
            <Button variant="ghost" size="md" onClick={() => setForceLoad(true)}>
              仍然尝试加载
            </Button>
          </div>
        </div>
      ) : (
        <iframe
          key={`${target.url}-${reloadKey}`}
          src={target.url}
          title={target.tool.name}
          className="w-full h-[68vh] rounded-[var(--vn-radius-sm)] border border-[var(--vn-border)] bg-[var(--vn-surface)]"
          sandbox="allow-same-origin allow-scripts allow-forms allow-popups"
        />
      )}
    </Modal>
  );
}
