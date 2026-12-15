import { AppWindow, Copy, ExternalLink, Link2, Pencil } from 'lucide-react';
import type { IconMode, NetworkMode, Tool } from '@van-nav/contracts';
import { Badge, cn } from '@van-nav/ui';
import { ToolIcon } from './ToolIcon.tsx';

export interface ToolCardProps {
  tool: Tool;
  shortcutIndex?: number;
  networkMode: NetworkMode;
  jumpTargetBlank: boolean;
  iconMode: IconMode;
  faviconFallback: string;
  compact: boolean;
  enableShortlink: boolean;
  enableIframeEmbed: boolean;
  categoryPath?: string;
  isLoggedIn: boolean;
  onCopyUrl: (url: string, label: string) => void;
  onOpenIframe: (tool: Tool, resolvedUrl: string) => void;
  onQuickEdit: (tool: Tool) => void;
  onRecordUse?: (tool: Tool) => void;
}

export function ToolCard({
  tool,
  shortcutIndex,
  networkMode,
  jumpTargetBlank,
  iconMode,
  faviconFallback,
  compact,
  enableShortlink,
  enableIframeEmbed,
  categoryPath,
  isLoggedIn,
  onCopyUrl,
  onOpenIframe,
  onQuickEdit,
  onRecordUse,
}: ToolCardProps) {
  const pureInternal = !tool.url && Boolean(tool.internalUrl);
  const resolvedUrl =
    pureInternal || (networkMode === 'internal' && tool.internalUrl)
      ? tool.internalUrl
      : tool.url;
  const usingInternal = pureInternal || (networkMode === 'internal' && Boolean(tool.internalUrl));

  const shouldOpenIframe = enableIframeEmbed && tool.openMode === 'iframe';
  const target =
    tool.openMode === 'self'
      ? '_self'
      : tool.openMode === 'blank'
        ? '_blank'
        : jumpTargetBlank
          ? '_blank'
          : '_self';

  const handlePrimaryClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    onRecordUse?.(tool);
    if (shouldOpenIframe && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      e.preventDefault();
      onOpenIframe(tool, resolvedUrl);
    }
  };

  return (
    <div
      data-testid="tool-card"
      data-tool-id={tool.id}
      className={cn(
        'group relative vn-surface vn-surface-hover transition-all duration-150 flex flex-col justify-between',
        compact ? 'p-3' : 'p-4',
      )}
    >
      <a
        href={resolvedUrl}
        target={target}
        rel={target === '_blank' ? 'noopener noreferrer' : undefined}
        onClick={handlePrimaryClick}
        className="flex items-start gap-3 min-w-0 flex-1 vn-focus-ring rounded-[var(--vn-radius-sm)]"
      >
        <ToolIcon
          name={tool.name}
          logo={tool.logo}
          url={resolvedUrl}
          iconMode={iconMode}
          faviconFallback={faviconFallback}
          compact={compact}
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <h3
              className={cn(
                'font-semibold text-[var(--vn-fg)] truncate group-hover:text-[var(--vn-accent)] transition-colors',
                compact ? 'text-sm' : 'text-[15px]',
              )}
            >
              {tool.name}
            </h3>
            {usingInternal && (
              <Badge tone="success" className="shrink-0 text-[10px] px-1.5 py-0">
                {pureInternal ? '仅内网' : '内网'}
              </Badge>
            )}
            {tool.hide && (
              <Badge tone="warning" className="shrink-0 text-[10px] px-1.5 py-0">
                私密
              </Badge>
            )}
          </div>

          {!compact && (
            <p className="text-xs text-[var(--vn-fg-muted)] line-clamp-2 mt-1 leading-relaxed min-h-[1.25rem]">
              {tool.desc || resolvedUrl.replace(/^https?:\/\//, '')}
            </p>
          )}

          {compact && tool.desc && (
            <p className="text-[11px] text-[var(--vn-fg-subtle)] truncate mt-0.5">
              {tool.desc}
            </p>
          )}
        </div>
      </a>

      {/* Meta strip: tags, shortlink, category path, keyboard shortcut */}
      <div className="mt-2.5 pt-2 border-t border-[var(--vn-border)]/60 flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1 flex-wrap min-w-0">
          {categoryPath && (
            <span className="text-[var(--vn-fg-subtle)] truncate max-w-[140px]">
              {categoryPath}
            </span>
          )}
          {tool.tags?.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="max-w-full truncate px-1.5 py-0.5 rounded-[var(--vn-radius-sm)] bg-[var(--vn-accent-soft)] text-[var(--vn-accent)] font-medium leading-none"
            >
              #{tag}
            </span>
          ))}
          {enableShortlink && tool.shortCode && (
            <button
              type="button"
              onClick={() => onCopyUrl(`${window.location.origin}/s/${tool.shortCode}`, '短链')}
              title={`复制短链 /s/${tool.shortCode}`}
              className="max-w-full overflow-hidden inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[var(--vn-radius-sm)] bg-[var(--vn-bg-subtle)] text-[var(--vn-fg-muted)] hover:text-[var(--vn-accent)] vn-mono cursor-pointer leading-none"
            >
              <Link2 className="h-2.5 w-2.5" />
              /s/{tool.shortCode}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {typeof shortcutIndex === 'number' && shortcutIndex >= 0 && shortcutIndex < 9 && (
            <kbd className="vn-mono px-1.5 py-0.5 text-[10px] rounded border border-[var(--vn-border)] bg-[var(--vn-bg-subtle)] text-[var(--vn-fg-subtle)]">
              ⌘{shortcutIndex + 1}
            </kbd>
          )}
        </div>
      </div>

      {/* Floating hover action bar */}
      <div className="vn-card-actions pointer-events-none group-hover:pointer-events-auto focus-within:pointer-events-auto absolute top-2 right-2 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity bg-[var(--vn-surface-elevated)]/95 border border-[var(--vn-border)] rounded-[var(--vn-radius-sm)] p-0.5 shadow-[var(--vn-shadow-sm)]">
        <button
          type="button"
          title="复制链接"
          aria-label={`复制 ${tool.name} 链接`}
          onClick={() => onCopyUrl(resolvedUrl, '链接')}
          className="p-1.5 rounded text-[var(--vn-fg-muted)] hover:text-[var(--vn-fg)] hover:bg-[var(--vn-bg-subtle)] cursor-pointer"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>

        {enableIframeEmbed && (
          <button
            type="button"
            title="页内嵌入打开"
            aria-label={`页内嵌入打开 ${tool.name}`}
            onClick={() => onOpenIframe(tool, resolvedUrl)}
            className="p-1.5 rounded text-[var(--vn-fg-muted)] hover:text-[var(--vn-fg)] hover:bg-[var(--vn-bg-subtle)] cursor-pointer"
          >
            <AppWindow className="h-3.5 w-3.5" />
          </button>
        )}

        <a
          href={resolvedUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="新标签打开"
          aria-label={`新标签打开 ${tool.name}`}
          onClick={() => onRecordUse?.(tool)}
          className="p-1.5 rounded text-[var(--vn-fg-muted)] hover:text-[var(--vn-fg)] hover:bg-[var(--vn-bg-subtle)]"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </a>

        {isLoggedIn && (
          <button
            type="button"
            title="快捷编辑"
            aria-label={`编辑 ${tool.name}`}
            onClick={() => onQuickEdit(tool)}
            className="p-1.5 rounded text-[var(--vn-fg-muted)] hover:text-[var(--vn-accent)] hover:bg-[var(--vn-accent-soft)] cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
