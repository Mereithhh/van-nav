import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Compass, ExternalLink, PanelsTopLeft, RefreshCw, Search, Settings2, X } from 'lucide-react';
import pinyin from 'pinyin-match';
import {
  buildCatelogTree, collectDescendantKeys, createVanNavClient, normalizeBaseUrl,
  type PublicDataPayload, type Tool,
} from '@van-nav/contracts';
import { Button, Field, Input, cn } from '@van-nav/ui';
import { applyExtensionTheme, validateServer } from '../../lib/storage.ts';
import { adminURL } from '../../lib/adminURL.ts';

type Site = { baseUrl: string; token: string };
const key = 'vn_newtab_site';

function safeLink(tool: Tool) {
  for (const raw of [tool.url, tool.internalUrl]) {
    if (!raw || !/^https?:\/\//i.test(raw)) continue;
    try {
      const url = new URL(raw);
      if (!url.username && !url.password) return url.href;
    } catch { /* Try the other address. */ }
  }
  return null;
}

async function readSite({ baseUrl, token }: Site) {
  validateServer(baseUrl);
  const client = createVanNavClient({
    baseUrl, getToken: () => token,
    fetchImpl: (url, init) => fetch(url, { ...init, redirect: 'error', credentials: 'omit',
      cache: 'no-store', signal: AbortSignal.timeout(12000) }),
  });
  const data = await client.getPublicData();
  if (data?.authRequired || (token && !data?.isLogin)) throw new Error('请为此站点填写有效的 API Token');
  if (!data?.setting || !Array.isArray(data.tools) || !Array.isArray(data.catelogs)) {
    throw new Error('未识别到 Van Nav，请检查站点地址');
  }
  return data;
}

function Icon({ tool, base, enabled }: { tool: Tool; base: string; enabled: boolean }) {
  const [failed, setFailed] = useState(false);
  const src = /^data:image\/(png|jpeg|webp|gif|x-icon);base64,/i.test(tool.logo)
    ? tool.logo : /^https?:\/\//i.test(tool.logo) ? `${base}/api/img?url=${encodeURIComponent(tool.logo)}` : '';
  return <span className="size-10 shrink-0 grid place-items-center bg-[var(--vn-accent-soft)] text-[var(--vn-accent)] rounded-[var(--vn-radius-sm)] font-semibold text-lg">
    {enabled && src && !failed ? <img alt="" loading="lazy" referrerPolicy="no-referrer" className="size-6 object-contain" src={src} onError={() => setFailed(true)} /> : Array.from(tool.name)[0]}
  </span>;
}

function Navigation({ site, data, edit, reload, busy, error }: {
  site: Site; data: PublicDataPayload; edit: () => void; reload: () => void; busy: boolean; error: string;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(0);
  const [active, setActive] = useState(0);
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const tree = useMemo(() => buildCatelogTree(data.catelogs, data.tools), [data]);
  const items = useMemo(() => {
    const scope = category ? collectDescendantKeys(tree, category) : null;
    const q = query.trim().toLowerCase();
    return data.tools.flatMap(tool => {
      if (scope && !(tool.catelogId ? scope.ids.has(tool.catelogId) : scope.names.has(tool.catelog))) return [];
      const href = safeLink(tool);
      if (!href) return [];
      if (q && ![tool.name, tool.desc, href, tool.catelog, tool.shortCode, ...(tool.tags || [])]
        .some(text => text && (text.toLowerCase().includes(q) || pinyin.match(text, q)))) return [];
      return [{ tool, href }];
    });
  }, [data, category, tree, query]);
  useEffect(() => {
    if (category && !tree.some(cat => cat.id === category)) setCategory(0);
    setActive(0);
  }, [category, tree, query]);
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (e.key === '/' && e.target !== search.current && !e.isComposing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  const { setting } = data;
  return (
    <main className="mx-auto max-w-6xl px-5 sm:px-10 py-6 min-h-screen">
      <header className="flex items-center gap-2">
        <a href={site.baseUrl} rel="noreferrer" className="mr-auto flex gap-2 items-center min-w-0 text-sm">
          <Compass className="size-5 text-[var(--vn-accent)] shrink-0" />
          <span className="truncate">{new URL(site.baseUrl).host}</span><ExternalLink className="size-3 shrink-0" />
        </a>
        {!setting.hideAdmin && <a href={adminURL(site.baseUrl, setting.adminPath)} rel="noreferrer"
          className="vn-surface vn-surface-hover px-3 h-9 text-xs inline-flex gap-2 items-center">
          <PanelsTopLeft className="size-4" />后台</a>}
        <Button size="icon" variant="ghost" aria-label="刷新书签" disabled={busy} onClick={reload}>
          <RefreshCw className={cn('size-4', busy && 'animate-spin')} /></Button>
        <Button size="icon" variant="ghost" aria-label="新标签页设置" onClick={edit}><Settings2 className="size-4" /></Button>
      </header>
      <div className="pt-[9vh] pb-8 max-w-2xl mx-auto text-center">
        <h1 className="vn-display text-4xl font-semibold tracking-tight break-words mb-7">{setting.title || 'Van Nav'}</h1>
        <div className="vn-surface flex items-center gap-3 px-5 py-4 focus-within:ring-2 focus-within:ring-[var(--vn-accent)]">
          <Search className="size-5 text-[var(--vn-fg-muted)] shrink-0" />
          <input ref={search} aria-label="搜索站内书签" placeholder="搜索书签、标签或拼音" value={query}
            className="text-base min-w-0 flex-1 outline-none bg-transparent" onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Escape') { setQuery(''); search.current?.blur(); }
              if (!items.length) return;
              if (e.key === 'Enter') results.current?.querySelectorAll('a')[active]?.click();
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const next = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
                setActive(next);
                results.current?.querySelectorAll('a')[next]?.scrollIntoView({ block: 'nearest' });
              }
            }} />
          {query ? <button aria-label="清空搜索" onClick={() => { setQuery(''); search.current?.focus(); }}><X className="size-4" /></button> :
            <kbd className="vn-mono text-xs text-[var(--vn-fg-muted)] border px-2 py-1 rounded">/</kbd>}
        </div>
      </div>
      {error && <p role="alert" className="text-center mb-5 text-sm text-[var(--vn-danger)]">{error}</p>}
      <nav className="flex flex-wrap gap-2 justify-center mb-8" aria-label="筛选分类">
        {[{id:0, name:'全部', toolCount:data.tools.length}, ...tree].map(cat =>
          <Button key={cat.id} size="sm" variant={cat.id === category ? 'primary' : 'ghost'}
            aria-pressed={cat.id === category} onClick={() => setCategory(cat.id)}>
            {cat.name}<span className="text-[10px] opacity-70">{cat.toolCount}</span>
          </Button>)}
      </nav>
      <div ref={results} className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {items.map(({tool,href},i) => <a key={tool.id} href={href} rel="noreferrer" title={href}
          className={cn('vn-surface vn-surface-hover p-4 flex items-center gap-3 transition-colors min-w-0',
            (query || active > 0) && i === active && 'ring-2 ring-[var(--vn-accent)]')}>
          <Icon tool={tool} base={site.baseUrl} enabled={!data.siteConfig?.noImageMode && setting.iconMode !== 'none'} />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{tool.name}</div>
            <div className="mt-1 truncate text-xs text-[var(--vn-fg-muted)]">{tool.desc || new URL(href).host}</div>
          </div>
        </a>)}
      </div>
      {!items.length && <div className="text-center text-sm py-12 space-y-4">
        <p>{query || category ? '未找到匹配的书签' : '这里还没有可用的书签'}</p>
        {Boolean(query || category) && <Button variant="outline" onClick={() => { setQuery(''); setCategory(0); }}>清除筛选</Button>}
      </div>}
    </main>
  );
}

export default function App() {
  const [site, setSite] = useState<Site>();
  const [data, setData] = useState<PublicDataPayload>();
  const [url, setURL] = useState('');
  const [token, setToken] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const request = useRef(0);
  const ownSave = useRef<Site | null>(null);
  const connect = useCallback(async (candidate: Site, save = false) => {
    const id = ++request.current;
    setBusy(true);
    setError('');
    try {
      const result = await readSite(candidate);
      if (id !== request.current) return;
      if (save) {
        ownSave.current = candidate;
        await browser.storage.local.set({[key]: candidate});
        if (id !== request.current) return;
      }
      setSite(candidate);
      setData(result);
      setEditing(false);
      applyExtensionTheme(result.setting.defaultTheme || 'system', result.setting.themePreset || 'classic');
      document.title = result.setting.title || 'Van Nav';
    } catch (e) {
      if (id === request.current) {
        const reason = (e as Error).message;
        setError(reason === 'Failed to fetch' ? '无法连接，请确认站点地址和网络。' : reason);
      }
    } finally { if (id === request.current) setBusy(false); }
  }, []);
  useEffect(() => {
    let disposed = false;
    const load = async () => {
      const saved = (await browser.storage.local.get(key))[key] as Site | undefined;
      if (disposed) return;
      setSite(saved); setURL(saved?.baseUrl || ''); setToken(saved?.token || '');
      if (saved) void connect(saved);
      else { setBusy(false); setEditing(true); }
    };
    void load();
    // Clear an authenticated view in other open tabs immediately on disconnect.
    const changed = (changes: Record<string, unknown>) => {
      if (!changes[key]) return;
      const value = (changes[key] as {newValue?: Site}).newValue;
      if (value && ownSave.current?.baseUrl === value.baseUrl && ownSave.current.token === value.token) {
        ownSave.current = null;
        return;
      }
      ownSave.current = null;
      request.current++;
      setData(undefined);
      setError('');
      setEditing(false);
      setBusy(true);
      void load();
    };
    browser.storage.onChanged.addListener(changed);
    return () => {
      browser.storage.onChanged.removeListener(changed);
      disposed = true;
      request.current++;
    };
  }, [connect]);
  if (data && site && !editing) {
    return <Navigation site={site} data={data} busy={busy} error={error} reload={() => connect(site)}
      edit={() => { request.current++; setBusy(false); setURL(site.baseUrl); setToken(site.token); setError(''); setEditing(true); }} />;
  }
  return (
    <main className="grid min-h-screen place-content-center px-5 py-10">
      <form className="vn-surface w-full sm:w-[440px] p-7 space-y-5" onSubmit={e => {
        e.preventDefault();
        void connect({ baseUrl: normalizeBaseUrl(url), token: token.trim() }, true);
      }}>
        <Compass className="size-10 text-[var(--vn-accent)]" />
        <div>
          <h1 className="vn-display text-2xl font-semibold">Van Nav 新标签页</h1>
          <p className="mt-2 text-sm text-[var(--vn-fg-muted)]">连接自己的导航站，新标签页就能搜索和打开书签。</p>
        </div>
        {error && <p role="alert" className="text-sm text-[var(--vn-danger)]">{error}</p>}
        {busy && !editing ? <p role="status">正在载入书签…</p> : <>
          <Field label="站点地址">
            <Input type="url" placeholder="https://nav.example.com" required value={url} disabled={busy}
              onChange={e => { setURL(e.target.value); setToken(''); }} />
          </Field>
          <Field label="API Token（可选）" hint="公开站点留空。私有站点请填写令牌，令牌仅保存在本机。有令牌时新标签页会显示隐藏书签。">
            <Input type="password" autoComplete="off" value={token} disabled={busy} onChange={e => setToken(e.target.value)} />
          </Field>
          <div className="flex items-center justify-end gap-2">
            {site && <Button type="button" variant="ghost" disabled={busy} onClick={async () => {
              await browser.storage.local.remove(key);
              setToken(''); setURL('');
            }}>断开</Button>}
            {data && <Button type="button" variant="outline" disabled={busy} onClick={() => { setError(''); setEditing(false); }}>取消</Button>}
            <Button type="submit" loading={busy}>连接并保存 <ArrowRight className="size-4" /></Button>
          </div>
        </>}
      </form>
    </main>
  );
}
