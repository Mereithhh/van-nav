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

export async function saveExtensionConfig(patch: Partial<ExtensionConfig>): Promise<ExtensionConfig> {
  const current = await getExtensionConfig();
  const next: ExtensionConfig = {
    ...current,
    ...patch,
    baseUrl: patch.baseUrl !== undefined ? normalizeBaseUrl(patch.baseUrl) : current.baseUrl,
  };
  await browser.storage.local.set({ [CONFIG_KEY]: next });
  return next;
}

export async function getSyncStore(): Promise<ExtensionSyncStateStore> {
  const res = await browser.storage.local.get(SYNC_STORE_KEY);
  const raw = res[SYNC_STORE_KEY] as Partial<ExtensionSyncStateStore> | undefined;
  return {
    snapshot: raw?.snapshot ?? { revision: 0, folderHashes: {}, toolHashes: {} },
    browserToUuid: raw?.browserToUuid ?? {},
  };
}

export async function saveSyncStore(store: ExtensionSyncStateStore): Promise<void> {
  await browser.storage.local.set({ [SYNC_STORE_KEY]: store });
}

export function createClientFromConfig(cfg: ExtensionConfig) {
  return createVanNavClient({
    baseUrl: cfg.baseUrl,
    getToken: () => cfg.token,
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
