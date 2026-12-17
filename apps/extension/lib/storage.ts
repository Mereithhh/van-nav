import {
  createVanNavClient,
  normalizeBaseUrl,
  type ConflictPolicy,
  type SyncDirection,
  type SyncSnapshot,
  type ThemeMode,
} from '@van-nav/contracts';

export interface ExtensionConfig {
  baseUrl: string;
  token: string;
  clientId: string;
  syncEnabled: boolean;
  syncDirection: SyncDirection;
  conflictPolicy: ConflictPolicy;
  syncRootFolderName: string;
  syncIntervalMinutes: number;
  themePreset: string;
  themeMode: ThemeMode;
  lastSyncAt?: string;
  lastSyncRevision?: number;
  lastSyncSummary?: string;
  lastSyncError?: string;
}

export interface ExtensionSyncStateStore {
  scope?: string;
  snapshot: SyncSnapshot;
  browserToUuid: Record<string, string>;
}

const CONFIG_KEY = 'vn_ext_config';
const SYNC_STORE_KEY = 'vn_ext_sync_store';

function generateClientId(): string {
  return `vn-ext-${crypto.randomUUID().slice(0, 8)}`;
}

export const DEFAULT_EXTENSION_CONFIG: ExtensionConfig = {
  baseUrl: '',
  token: '',
  clientId: '',
  syncEnabled: false,
  syncDirection: 'bidirectional',
  conflictPolicy: 'newest_wins',
  syncRootFolderName: 'VanNav',
  syncIntervalMinutes: 15,
  themePreset: 'classic',
  themeMode: 'system',
};

export async function getExtensionConfig(): Promise<ExtensionConfig> {
  const res = await browser.storage.local.get(CONFIG_KEY);
  const saved = (res[CONFIG_KEY] || {}) as Partial<ExtensionConfig>;
  const merged: ExtensionConfig = {
    ...DEFAULT_EXTENSION_CONFIG,
    ...saved,
    clientId: saved.clientId || generateClientId(),
  };
  if (!saved.clientId) {
    await browser.storage.local.set({ [CONFIG_KEY]: merged });
  }
  return merged;
}

export function validateServer(raw: string) {
  if (!import.meta.env.CHROME) return;
  const url = new URL(raw);
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new Error('请使用 HTTPS 服务地址，仅本机回环地址允许 HTTP');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('服务地址不能包含账号、密码、查询参数或片段');
  }
}

export async function saveExtensionConfig(patch: Partial<ExtensionConfig>): Promise<ExtensionConfig> {
  const current = await getExtensionConfig();
  const next: ExtensionConfig = {
    ...current,
    ...patch,
    baseUrl: patch.baseUrl !== undefined ? normalizeBaseUrl(patch.baseUrl) : current.baseUrl,
  };
  if (patch.baseUrl !== undefined && next.baseUrl) validateServer(next.baseUrl);
  if (current.baseUrl !== next.baseUrl || current.syncRootFolderName !== next.syncRootFolderName) {
    delete next.lastSyncAt;
    delete next.lastSyncRevision;
    delete next.lastSyncSummary;
    delete next.lastSyncError;
  }
  await browser.storage.local.set({ [CONFIG_KEY]: next });
  return next;
}

export async function getSyncStore(): Promise<ExtensionSyncStateStore> {
  const res = await browser.storage.local.get(SYNC_STORE_KEY);
  const raw = res[SYNC_STORE_KEY] as Partial<ExtensionSyncStateStore> | undefined;
  return {
    scope: raw?.scope,
    snapshot: raw?.snapshot ?? { revision: 0, folderHashes: {}, toolHashes: {} },
    browserToUuid: raw?.browserToUuid ?? {},
  };
}

export async function saveSyncStore(store: ExtensionSyncStateStore): Promise<void> {
  await browser.storage.local.set({ [SYNC_STORE_KEY]: store });
}

export function createClientFromConfig(cfg: ExtensionConfig, signal?: AbortSignal) {
  validateServer(cfg.baseUrl);
  return createVanNavClient({
    baseUrl: cfg.baseUrl,
    getToken: () => cfg.token,
    // Never forward bookmark payloads through an API redirect to a different server.
    fetchImpl: (input, init) => fetch(input, { ...init, signal: signal ?? init?.signal, redirect: 'error' }),
  });
}

export function applyExtensionTheme(mode: ThemeMode, preset: string) {
  const resolved =
    mode === 'system'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : mode;
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.setAttribute('data-preset', preset || 'studio');
}
