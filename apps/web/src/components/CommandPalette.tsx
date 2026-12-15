import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CornerDownLeft,
  ExternalLink,
  Globe,
  Moon,
  Network,
  Palette,
  Search,
  Settings,
  SquareArrowOutUpRight,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { IconMode, NetworkMode, Tool } from '@van-nav/contracts';
import { Badge, cn } from '@van-nav/ui';
import { DESIGN_PRESETS } from '../lib/presets.ts';
import { matchTool } from '../lib/search.ts';
import { ToolIcon } from './ToolIcon.tsx';

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tools: Tool[];
  networkMode: NetworkMode;
  hasInternalUrls: boolean;
  resolvedDark: boolean;
  effectiveJumpBlank: boolean;
  activePreset: string;
  hideTheme?: boolean;
  hideAdmin?: boolean;
  hideJump?: boolean;
  iconMode: IconMode;
  faviconFallback: string;
  loggedIn: boolean;
  hasFrequentUsage: boolean;
  onOpenTool: (tool: Tool) => void;
  onSelectPreset: (presetId: string) => void;
  onToggleDark: () => void;
  onToggleNetwork: () => void;
  onToggleJumpBlank: () => void;
  onGoAdmin: () => void;
  onClearFrequent: () => void;
}

interface PaletteItem {
  id: string;
  group: 'tools' | 'actions';
  title: string;
  subtitle?: string;
  badge?: string;
  tool?: Tool;
  icon?: React.ReactNode;
  run: () => void;
}

export default function CommandPalette({
  open,
  onOpenChange,
  tools,
  networkMode,
  hasInternalUrls,
  resolvedDark,
  effectiveJumpBlank,
  activePreset, hideTheme, hideAdmin, hideJump,
  iconMode,
  faviconFallback,
  loggedIn,
  hasFrequentUsage,
  onOpenTool,
  onSelectPreset,
  onToggleDark,
  onToggleNetwork,
  onToggleJumpBlank,
  onGoAdmin,
  onClearFrequent,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      const dialog = dialogRef.current!;
      const previous = document.activeElement as HTMLElement | null;
      dialog.showModal();
      inputRef.current?.focus();
      return () => {
        dialog.close();
        previous?.focus({ preventScroll: true });
      };
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();

    const matchedTools = (q ? tools.filter((t) => matchTool(t, q)) : tools)
      .slice(0, q ? 12 : 6)
      .map<PaletteItem>((tool) => {
        const resolvedUrl =
          !tool.url || (networkMode === 'internal' && tool.internalUrl)
            ? tool.internalUrl
            : tool.url;
        return {
          id: `tool-${tool.id}`,
          group: 'tools',
          title: tool.name,
          subtitle: tool.desc || resolvedUrl.replace(/^https?:\/\//, ''),
          badge: tool.shortCode ? `/s/${tool.shortCode}` : tool.catelog || undefined,
          tool,
          run: () => {
            onOpenTool(tool);
            onOpenChange(false);
          },
        };
      });

    const allActions: Array<PaletteItem & { keywords: string }> = [
      {
        id: 'action-dark',
        group: 'actions',
        title: resolvedDark ? '切换到浅色模式' : '切换到暗色模式',
        subtitle: '立即切换前台浅色 / 暗色外观',
        keywords: 'dark light theme 暗色 浅色 夜间 白天 主题',
        icon: resolvedDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />,
        run: () => {
          onToggleDark();
          onOpenChange(false);
        },
      },
      ...(hasInternalUrls
        ? [
            {
              id: 'action-network',
              group: 'actions' as const,
              title: networkMode === 'internal' ? '切换至外网地址模式' : '切换至内网地址模式',
              subtitle: '在公网链接与局域网链接间一键切换',
              keywords: 'network internal external 内网 外网 局域网',
              icon: networkMode === 'internal' ? <Globe className="h-4 w-4" /> : <Network className="h-4 w-4" />,
              run: () => {
                onToggleNetwork();
                onOpenChange(false);
              },
            },
          ]
        : []),
      {
        id: 'action-jump',
        group: 'actions',
        title: effectiveJumpBlank ? '改为当前页直接打开' : '改为新标签页打开',
        subtitle: '调整点击书签卡片时的默认跳转方式',
        keywords: 'tab blank self 新标签 当前页 跳转',
        icon: <SquareArrowOutUpRight className="h-4 w-4" />,
        run: () => {
          onToggleJumpBlank();
          onOpenChange(false);
        },
      },
      {
        id: 'action-admin',
        group: 'actions',
        title: loggedIn ? '进入管理后台' : '登录管理后台',
        subtitle: '管理书签、多级分类、导入同步与系统设置',
        keywords: 'admin login settings 后台 管理 登录 设置',
        icon: <Settings className="h-4 w-4" />,
        run: () => {
          onGoAdmin();
          onOpenChange(false);
        },
      },
      ...DESIGN_PRESETS.map((p) => ({
        id: `action-preset-${p.id}`,
        group: 'actions' as const,
        title: `切换主题：${p.name}`,
        subtitle: p.description,
        badge: activePreset === p.id ? '当前' : p.layout === 'topnav' ? '顶部横栏' : '左侧树',
        keywords: `theme preset 主题 风格 ${p.id} ${p.name} ${p.description}`.toLowerCase(),
        icon: <Palette className="h-4 w-4" />,
        run: () => {
          onSelectPreset(p.id);
          onOpenChange(false);
        },
      })),
      ...(hasFrequentUsage
        ? [
            {
              id: 'action-clear-frequent',
              group: 'actions' as const,
              title: '清空「最近常用」记录',
              subtitle: '清除本机浏览器记录的书签点击热度',
              keywords: 'clear frequent history 清空 常用 历史',
              icon: <Trash2 className="h-4 w-4" />,
              run: () => {
                onClearFrequent();
                onOpenChange(false);
              },
            },
          ]
        : []),
    ];

    const actions = allActions.filter(({ id }) => {
      if (hideTheme && (id === 'action-dark' || id.startsWith('action-preset-'))) return false;
      if (hideJump && id === 'action-jump') return false;
      return !(hideAdmin && id === 'action-admin');
    });
    const matchedActions = q
      ? actions.filter(
          (a) =>
            a.title.toLowerCase().includes(q) ||
            (a.subtitle || '').toLowerCase().includes(q) ||
            a.keywords.includes(q),
        )
      : actions.slice(0, 6);

    return [...matchedTools, ...matchedActions];
  }, [
    query,
    tools,
    networkMode,
    hasInternalUrls,
    resolvedDark,
    effectiveJumpBlank,
    activePreset, hideTheme, hideAdmin, hideJump,
    loggedIn,
    hasFrequentUsage,
    onOpenTool,
    onSelectPreset,
    onToggleDark,
    onToggleNetwork,
    onToggleJumpBlank,
    onGoAdmin,
    onClearFrequent,
    onOpenChange,
  ]);

  useEffect(() => {
    setActiveIndex((idx) => (items.length === 0 ? 0 : Math.min(idx, items.length - 1)));
  }, [items.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target !== inputRef.current || e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onOpenChange(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (items.length ? (i + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        items[activeIndex].run();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, activeIndex, onOpenChange]);

  useEffect(() => {
    dialogRef.current?.querySelector(`[data-result="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, query]);

  if (!open) return null;

  const toolItems = items.filter((i) => i.group === 'tools');
  const actionItems = items.filter((i) => i.group === 'actions');

  return (
    <dialog
      ref={dialogRef}
      aria-label="命令面板"
      onCancel={(e) => { e.preventDefault(); onOpenChange(false); }}
      data-testid="command-palette"
      className="fixed inset-0 w-full max-w-none h-dvh max-h-none m-0 border-0 bg-transparent text-[var(--vn-fg)] open:flex items-start justify-center pt-[10dvh] px-4 backdrop:bg-[var(--vn-overlay)]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onOpenChange(false);
      }}
    >
      <div className="w-full max-w-xl vn-surface shadow-[var(--vn-shadow-lg)] overflow-hidden flex flex-col max-h-[78dvh]">
        <div className="flex items-center gap-2.5 px-4 h-12 border-b border-[var(--vn-border)]">
          <Search className="h-4 w-4 text-[var(--vn-fg-subtle)] shrink-0" />
          <input
            ref={inputRef}
            data-testid="command-palette-input"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="搜索书签、短链，或输入命令（如「暗色」「主题」「后台」）…"
            aria-label="搜索书签或命令"
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--vn-fg)] placeholder:text-[var(--vn-fg-subtle)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              aria-label="清空命令"
              onClick={() => { setQuery(''); setActiveIndex(0); inputRef.current?.focus(); }}
              className="p-1 rounded text-[var(--vn-fg-subtle)] hover:text-[var(--vn-fg)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd className="vn-mono text-[10px] px-1.5 py-0.5 rounded border border-[var(--vn-border)] text-[var(--vn-fg-subtle)]">
            ESC
          </kbd>
        </div>

        <div className="overflow-y-auto p-2 space-y-3">
          {items.length === 0 && (
            <div className="py-10 text-center text-sm text-[var(--vn-fg-muted)]">
              未找到匹配的书签或命令
            </div>
          )}

          {toolItems.length > 0 && (
            <div>
              <div className="px-2.5 pb-1 text-[11px] font-medium text-[var(--vn-fg-subtle)]">
                书签直达
              </div>
              <div className="space-y-0.5">
                {toolItems.map((item) => {
                  const idx = items.indexOf(item);
                  const active = idx === activeIndex;
                  const resolvedUrl = item.tool
                    ? !item.tool.url || (networkMode === 'internal' && item.tool.internalUrl)
                      ? item.tool.internalUrl
                      : item.tool.url
                    : '';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-result={idx}
                      onPointerMove={() => setActiveIndex(idx)}
                      onClick={item.run}
                      className={cn(
                        'w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-[var(--vn-radius-sm)] text-left transition-colors cursor-pointer',
                        active
                          ? 'bg-[var(--vn-accent-soft)] text-[var(--vn-accent)]'
                          : 'hover:bg-[var(--vn-bg-subtle)] text-[var(--vn-fg)]',
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.tool && (
                          <ToolIcon
                            name={item.tool.name}
                            logo={item.tool.logo}
                            url={resolvedUrl}
                            iconMode={iconMode}
                            faviconFallback={faviconFallback}
                            compact
                          />
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{item.title}</div>
                          {item.subtitle && (
                            <div className="text-xs text-[var(--vn-fg-subtle)] truncate">
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.badge && (
                          <Badge tone="neutral" className="text-[10px]">
                            {item.badge}
                          </Badge>
                        )}
                        <ExternalLink className="h-3.5 w-3.5 opacity-60" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {actionItems.length > 0 && (
            <div>
              <div className="px-2.5 pb-1 text-[11px] font-medium text-[var(--vn-fg-subtle)]">
                快捷命令
              </div>
              <div className="space-y-0.5">
                {actionItems.map((item) => {
                  const idx = items.indexOf(item);
                  const active = idx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-result={idx}
                      onPointerMove={() => setActiveIndex(idx)}
                      onClick={item.run}
                      className={cn(
                        'w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-[var(--vn-radius-sm)] text-left transition-colors cursor-pointer',
                        active
                          ? 'bg-[var(--vn-accent-soft)] text-[var(--vn-accent)]'
                          : 'hover:bg-[var(--vn-bg-subtle)] text-[var(--vn-fg)]',
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="h-7 w-7 rounded-[var(--vn-radius-sm)] border border-[var(--vn-border)] bg-[var(--vn-bg-subtle)] flex items-center justify-center shrink-0">
                          {item.icon}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{item.title}</div>
                          {item.subtitle && (
                            <div className="text-xs text-[var(--vn-fg-subtle)] truncate">
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                      </div>
                      {item.badge && (
                        <Badge tone={item.badge === '当前' ? 'accent' : 'neutral'} className="text-[10px] shrink-0">
                          {item.badge}
                        </Badge>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--vn-border)] bg-[var(--vn-bg-subtle)]/60 flex items-center justify-between text-[11px] text-[var(--vn-fg-subtle)]">
          <span className="flex items-center gap-3">
            <span>↑↓ 移动</span>
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft className="h-3 w-3" /> 执行
            </span>
          </span>
          <span className="vn-mono">⌘K 命令面板</span>
        </div>
      </div>
    </dialog>
  );
}
