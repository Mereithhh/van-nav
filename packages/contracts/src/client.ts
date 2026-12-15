import type {
  AddCatelogInput,
  AddToolInput,
  AdminAllPayload,
  ApiEnvelope,
  ApiToken,
  BookmarkImportRequest,
  BookmarkImportResult,
  EmbedCheckResult,
  LinkCheckSummary,
  PublicDataPayload,
  RefreshLogosResult,
  SearchEngine,
  Setting,
  SiteBackup,
  SiteConfig,
  SiteRestoreResult,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
  SyncState,
  Tool,
  UpdateCatelogInput,
  UpdateToolInput,
} from './types.ts';

export interface VanNavClientOptions {
  baseUrl?: string;
  getToken?: () => string | null | undefined;
  onUnauthorized?: () => void;
  fetchImpl?: typeof fetch;
}

export class VanNavApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'VanNavApiError';
    this.status = status;
  }
}

export function normalizeBaseUrl(raw?: string): string {
  if (!raw) return '';
  return raw.trim().replace(/\/+$/, '');
}

export function createVanNavClient(options: VanNavClientOptions = {}) {
  const fetcher = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const base = () => normalizeBaseUrl(options.baseUrl);

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body && typeof init.body === 'string') {
      headers.set('Content-Type', 'application/json');
    }
    const token = options.getToken?.();
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const res = await fetcher(`${base()}${path}`, {
      ...init,
      headers,
    });

    if (res.status === 401) {
      options.onUnauthorized?.();
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      if (!res.ok) {
        throw new VanNavApiError(`HTTP ${res.status}`, res.status);
      }
      throw new VanNavApiError('服务未返回 JSON 数据，请检查服务地址与代理设置', res.status);
    }

    const body = (await res.json()) as ApiEnvelope<T>;
    if (!res.ok || body.success === false) {
      throw new VanNavApiError(
        body.errorMessage || body.message || `Request failed (${res.status})`,
        res.status,
      );
    }
    return body.data as T;
  }

  return {
    request,

    // Public endpoints
    getPublicData: () => request<PublicDataPayload>('/api/'),
    getEnabledSearchEngines: () => request<SearchEngine[]>('/api/searchEngines'),
    checkEmbeddable: (url: string) =>
      request<EmbedCheckResult>(`/api/embed-check?url=${encodeURIComponent(url)}`),
    login: (name: string, password: string) =>
      request<{ user: { id: number; name: string }; token: string }>('/api/login', {
        method: 'POST',
        body: JSON.stringify({ name, password }),
      }),
    logout: () => request<void>('/api/logout'),

    // Admin overview & settings
    getAdminAll: () => request<AdminAllPayload>('/api/admin/all'),
    updateSetting: (setting: Setting) =>
      request<void>('/api/admin/setting', {
        method: 'PUT',
        body: JSON.stringify(setting),
      }),
    updateSiteConfig: (cfg: SiteConfig) =>
      request<void>('/api/admin/siteConfig', {
        method: 'PUT',
        body: JSON.stringify(cfg),
      }),
    updateUser: (payload: { id: number; name: string; password: string }) =>
      request<void>('/api/admin/user', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),

    // Tools
    addTool: (tool: AddToolInput) =>
      request<{ id: number; syncUuid?: string }>('/api/admin/tool', {
        method: 'POST',
        body: JSON.stringify(tool),
      }),
    updateTool: (tool: UpdateToolInput) =>
      request<void>(`/api/admin/tool/${tool.id}`, {
        method: 'PUT',
        body: JSON.stringify(tool),
      }),
    deleteTool: (id: number) =>
      request<void>(`/api/admin/tool/${id}`, { method: 'DELETE' }),
    updateToolsSort: (updates: Array<{ id: number; sort: number }>) =>
      request<void>('/api/admin/tools/sort', {
        method: 'PUT',
        body: JSON.stringify(updates),
      }),
    exportTools: () => request<Tool[]>('/api/admin/exportTools'),
    importTools: (tools: Tool[]) =>
      request<void>('/api/admin/importTools', {
        method: 'POST',
        body: JSON.stringify(tools),
      }),
    checkLinks: (payload: { catelog?: string; toolIds?: number[]; timeoutSeconds?: number }) =>
      request<LinkCheckSummary>('/api/admin/checkLinks', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    refreshLogos: (payload: { toolIds?: number[]; onlyMissing?: boolean }) =>
      request<RefreshLogosResult>('/api/admin/refreshLogos', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    // Categories
    addCatelog: (catelog: AddCatelogInput) =>
      request<{ id: number; syncUuid?: string }>('/api/admin/catelog', {
        method: 'POST',
        body: JSON.stringify(catelog),
      }),
    updateCatelog: (catelog: UpdateCatelogInput) =>
      request<void>(`/api/admin/catelog/${catelog.id}`, {
        method: 'PUT',
        body: JSON.stringify(catelog),
      }),
    deleteCatelog: (id: number) =>
      request<void>(`/api/admin/catelog/${id}`, { method: 'DELETE' }),

    // Search engines
    getAllSearchEngines: () => request<SearchEngine[]>('/api/admin/searchEngine'),
    addSearchEngine: (engine: Omit<SearchEngine, 'id'>) =>
      request<{ id: number }>('/api/admin/searchEngine', {
        method: 'POST',
        body: JSON.stringify(engine),
      }),
    updateSearchEngine: (engine: SearchEngine) =>
      request<void>(`/api/admin/searchEngine/${engine.id}`, {
        method: 'PUT',
        body: JSON.stringify(engine),
      }),
    deleteSearchEngine: (id: number) =>
      request<void>(`/api/admin/searchEngine/${id}`, { method: 'DELETE' }),
    updateSearchEngineSort: (updates: Array<{ id: number; sort: number }>) =>
      request<void>('/api/admin/searchEngines/sort', {
        method: 'PUT',
        body: JSON.stringify(updates),
      }),

    // API Tokens
    addApiToken: (name: string) =>
      request<ApiToken & { Value?: string; Name?: string }>('/api/admin/apiToken', {
        method: 'POST',
        body: JSON.stringify({ name }),
      }),
    deleteApiToken: (id: number) =>
      request<void>(`/api/admin/apiToken/${id}`, { method: 'DELETE' }),

    // Bookmarks HTML Import / Export
    importBookmarksHtml: (payload: BookmarkImportRequest) =>
      request<BookmarkImportResult>('/api/admin/bookmarks/import-html', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    exportBookmarksHtml: async () => {
      const headers = new Headers();
      const token = options.getToken?.();
      if (token) headers.set('Authorization', `Bearer ${token}`);
      const res = await fetcher(`${base()}/api/admin/bookmarks/export-html`, { headers });
      if (!res.ok) throw new VanNavApiError(`Export failed (${res.status})`, res.status);
      return res.text();
    },

    // Two-Way Bookmark Sync Protocol
    getSyncState: () => request<SyncState>('/api/admin/sync/state'),
    pullSync: (sinceRevision = 0) =>
      request<SyncPullResponse>(`/api/admin/sync/pull?since=${sinceRevision}`),
    pushSync: (payload: SyncPushRequest) =>
      request<SyncPushResponse>('/api/admin/sync/push', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    // Full Site Backup & Restore
    exportBackup: (includeImgs = true) =>
      request<SiteBackup>(`/api/admin/backup?includeImgs=${includeImgs ? '1' : '0'}`),
    restoreBackup: (backup: SiteBackup) =>
      request<SiteRestoreResult>('/api/admin/restore', {
        method: 'POST',
        body: JSON.stringify(backup),
      }),
  };
}

export type VanNavClient = ReturnType<typeof createVanNavClient>;
