import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChromeStoreLink } from '../../../components/ChromeStoreLink.tsx';
import { Copy, KeyRound, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Input } from '@van-nav/ui';
import { api } from '../../../lib/api.ts';
import { useToast } from '../../../lib/toast.tsx';
import { useAdminData } from '../AdminLayout.tsx';

export function TokensMcpTab() {
  const { data, refresh, adminBasePath } = useAdminData();
  const toast = useToast();
  const [name, setName] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [creating, setCreating] = useState(false);

  const tokens = data?.tokens ?? [];
  const sampleToken = tokens[0]?.value || '<YOUR_API_TOKEN>';
  const mcpHttpConfig = JSON.stringify(
    {
      mcpServers: {
        'van-nav': {
          type: 'http',
          url: `${window.location.origin}/mcp`,
          headers: {
            Authorization: `Bearer ${sampleToken}`,
          },
        },
      },
    },
    null,
    2,
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return toast.error('请输入 Token 备注名称');
    try {
      setCreating(true);
      await api.addApiToken(name.trim());
      setName('');
      setRevealed(false);
      toast.success('已创建 API Token');
      await refresh();
    } catch (err) {
      toast.error((err as Error).message || '创建失败');
    } finally {
      setCreating(false);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`已复制${label}`);
    } catch (err) {
      toast.error('复制失败，请检查剪贴板权限');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="vn-display text-lg font-semibold">API Token 与原生 MCP Server</h2>
        <p className="text-xs text-[var(--vn-fg-muted)]">
          令牌可用于扩展配对、REST API 和 MCP。请为每台设备单独创建令牌，便于独立停用。
        </p>
        <p className="mt-2 text-xs text-[var(--vn-fg-muted)] leading-relaxed">
          <ChromeStoreLink className="text-[var(--vn-accent)] hover:underline">从 Chrome 应用商店安装官方扩展</ChromeStoreLink>
          ，创建令牌后到
          <Link to={`${adminBasePath}/bookmarks`} className="text-[var(--vn-accent)] hover:underline">「书签导入与同步」</Link>
          复制配对 JSON。
        </p>
      </div>

      {/* Create token */}
      <form onSubmit={handleCreate} className="vn-surface p-4 flex flex-wrap items-center gap-2.5">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="输入 Token 备注名称（如 chrome-ext / claude-mcp）"
          className="flex-1 min-w-[220px]"
          required
        />
        <Button type="submit" variant="primary" loading={creating} data-testid="create-token-btn">
          <Plus className="h-4 w-4" />
          创建 Token
        </Button>
      </form>

      {/* Token list */}
      <div className="vn-surface divide-y divide-[var(--vn-border)]">
        {tokens.map((tk) => (
          <div key={tk.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[var(--vn-accent)]" />
                <span className="font-medium text-sm">{tk.name}</span>
                <Badge tone="success">生效中</Badge>
              </div>
              <div className="text-xs vn-mono text-[var(--vn-fg-subtle)] truncate max-w-xl">
                {revealed ? tk.value : '••••••••' + tk.value.slice(-4)}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button size="sm" variant="outline" onClick={() => copyText(tk.value, 'Token')}>
                <Copy className="h-3.5 w-3.5" />
                复制 Token
              </Button>
              <Button
                size="sm"
                variant="danger" aria-label={`吊销 Token ${tk.name}`}
                onClick={async () => {
                  if (!window.confirm(`确认吊销 Token「${tk.name}」？`)) return;
                  try {
                    await api.deleteApiToken(tk.id);
                    toast.success('已吊销 Token');
                    await refresh();
                  } catch (err) {
                    toast.error((err as Error).message || '操作失败，请重试');
                  }
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        ))}
        {tokens.length === 0 && (
          <div className="p-8 text-center text-sm text-[var(--vn-fg-muted)]">
            还没有 API Token，创建一个即可配对浏览器扩展或接入 AI Agent
          </div>
        )}
      </div>

      {/* MCP Configuration Card */}
      <div className="vn-surface p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">MCP Streamable HTTP 客户端配置（v3.0 · 10 个内置工具）</h3>
            <p className="text-xs text-[var(--vn-fg-muted)]">
              支持 <code className="vn-mono">list_tools</code> / <code className="vn-mono">search_tools</code> /{' '}
              <code className="vn-mono">add_tool</code> / <code className="vn-mono">update_tool</code> /{' '}
              <code className="vn-mono">delete_tool</code> / <code className="vn-mono">list_catelogs</code> /{' '}
              <code className="vn-mono">manage_catelog</code> / <code className="vn-mono">check_dead_links</code> /{' '}
              <code className="vn-mono">import_bookmarks_html</code> / <code className="vn-mono">get_sync_state</code>
            </p>
          </div>
          {tokens.length > 0 && (
            <Button size="sm" aria-pressed={revealed} onClick={() => setRevealed(!revealed)}>
              {revealed ? '隐藏令牌' : '显示令牌'}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => copyText(mcpHttpConfig, 'MCP 配置')}>
            <Copy className="h-3.5 w-3.5" />
            复制配置
          </Button>
        </div>
        <pre className="p-3.5 rounded-[var(--vn-radius-sm)] bg-[var(--vn-bg-subtle)] text-xs vn-mono overflow-x-auto text-[var(--vn-fg)]">
          {revealed || !tokens.length ? mcpHttpConfig : mcpHttpConfig.replace(sampleToken, '••••••••')}
        </pre>
      </div>
    </div>
  );
}
