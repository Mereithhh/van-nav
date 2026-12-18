export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
export type IconMode = 'cached' | 'direct' | 'none';
export type OpenMode = 'default' | 'blank' | 'self' | 'iframe';
export type NetworkMode = 'external' | 'internal';
export type ConflictPolicy = 'newest_wins' | 'server_wins' | 'client_wins' | 'merge';
export type SyncDirection = 'bidirectional' | 'push_only' | 'pull_only';

export interface Setting {
  id: number;
  favicon: string;
  title: string;
  govRecord: string;
  logo192: string;
  logo512: string;
  hideAdmin: boolean;
  hideGithub: boolean;
  hideToggleJumpTarget: boolean;
  jumpTargetBlank: boolean;
  hideThemeSwitch: boolean;
  disableTimeBasedTheme: boolean;
  defaultTheme: ThemeMode;
  enableSearchEngine: boolean;
  privateMode: boolean;
  customCSS: string;
  customHeader: string;
  customFooter: string;
  faviconFallback: string;
  // v3.0 additions
  adminPath: string;
  themePreset: string;
  gridColumns: number; // 0 = auto, 3..6 = fixed desktop columns
  iconMode: IconMode;
  enableShortlink: boolean;
  enableIframeEmbed: boolean;
  defaultCatelogId: number;
  layoutWidth: 'normal' | 'wide' | 'full';
}

export interface SiteConfig {
  id: number;
  noImageMode: boolean;
  compactMode: boolean;
}

export interface Tool {
  id: number;
  syncUuid: string;
  name: string;
  url: string;
  internalUrl: string;
  logo: string;
  catelog: string;
  catelogId?: number | null;
  tags: string[];
  desc: string;
  sort: number;
  hide: boolean;
  shortCode: string;
  openMode: OpenMode;
  updatedAt: string;
  revision: number;
}

export interface Catelog {
  id: number;
  syncUuid: string;
  name: string;
  parentId: number | null;
  sort: number;
  hide: boolean;
  updatedAt: string;
  revision: number;
}

export interface CatelogTreeNode extends Catelog {
  children: CatelogTreeNode[];
  depth: number;
  path: string; // e.g. "开发 / 云服务"
  toolCount: number;
}

export interface ApiToken {
  id: number;
  name: string;
  value: string;
  disabled: number;
}

export interface UserInfo {
  id: number;
  name: string;
}

export interface SearchEngine {
  id: number;
  name: string;
  baseUrl: string;
  queryParam: string;
  logo: string;
  sort: number;
  enabled: boolean;
}

export interface LinkCheckResult {
  id: number;
  name: string;
  url: string;
  catelog: string;
  statusCode: number;
  alive: boolean;
  latencyMs: number;
  error?: string;
  redirectHost?: string;
  unverified?: boolean;
}

export interface LinkCheckSummary {
  total: number;
  alive: number;
  dead: number;
  unverified?: number;
  results: LinkCheckResult[];
}

export interface EmbedCheckResult {
  url: string;
  embeddable: boolean;
  reason?: string;
  xFrameOptions?: string;
  frameAncestors?: string;
}

export interface PublicDataPayload {
  revision?: number;
  tools: Tool[];
  catelogs: Catelog[];
  tags: string[];
  setting: Setting;
  siteConfig?: SiteConfig;
  isLogin: boolean;
  authRequired: boolean;
}

export interface AdminAllPayload {
  tools: Tool[];
  catelogs: Catelog[];
  tags: string[];
  setting: Setting;
  siteConfig: SiteConfig;
  user: UserInfo;
  tokens: ApiToken[];
  syncState?: SyncState;
  isDefaultPassword?: boolean;
}

export interface SiteBackupImg {
  id: number;
  url: string;
  value: string;
}

export interface SiteBackup {
  version: number;
  exportedAt: string;
  setting: Setting;
  siteConfig: SiteConfig;
  catelogs: Catelog[];
  tools: Tool[];
  searchEngines: SearchEngine[];
  imgs: SiteBackupImg[];
}

export interface SiteRestoreResult {
  catelogs: number;
  tools: number;
  searchEngines: number;
  imgs: number;
}

export interface ApiEnvelope<T = unknown> {
  success: boolean;
  message?: string;
  errorMessage?: string;
  data?: T;
}

// --- DTOs ---

export interface AddToolInput {
  name: string;
  url: string;
  internalUrl?: string;
  logo?: string;
  catelog?: string;
  catelogId?: number | null;
  tags?: string[];
  desc?: string;
  sort?: number;
  hide?: boolean;
  shortCode?: string;
  openMode?: OpenMode;
  syncUuid?: string;
}

export interface UpdateToolInput extends AddToolInput {
  id: number;
}

export interface AddCatelogInput {
  name: string;
  parentId?: number | null;
  sort?: number;
  hide?: boolean;
  syncUuid?: string;
}

export interface UpdateCatelogInput extends AddCatelogInput {
  id: number;
}

// --- Bookmark HTML Import / Export ---

export interface ParsedBookmarkItem {
  name: string;
  url: string;
  logo?: string;
  desc?: string;
  folderPath: string[]; // nested folder names
  tags?: string[];
  addDate?: number;
}

export interface BookmarkImportRequest {
  html: string;
  rootCatelog?: string;
  flattenDepth?: number; // 0 = preserve full tree, 1 = flatten to top folder
  dedupeByUrl?: boolean;
  hideImported?: boolean;
}

export interface BookmarkImportResult {
  importedTools: number;
  skippedDuplicates: number;
  createdCatelogs: number;
  totalParsed: number;
}

export interface RefreshLogosResult {
  total: number;
  updated: number;
  skipped: number;
  failed: number;
}

// --- Two-Way Sync Protocol ---

export interface SyncTombstone {
  entityType: 'tool' | 'catelog';
  syncUuid: string;
  deletedAt: string;
  revision: number;
}

export interface SyncState {
  revision: number;
  toolCount: number;
  catelogCount: number;
  serverTime: string;
}

export interface SyncPullResponse {
  revision: number;
  serverTime: string;
  tools: Tool[];
  catelogs: Catelog[];
  tombstones: SyncTombstone[];
}

export interface SyncCatelogMutation {
  syncUuid: string;
  name: string;
  parentSyncUuid?: string | null;
  sort: number;
  hide: boolean;
  updatedAt: string;
  deleted?: boolean;
}

export interface SyncToolMutation {
  syncUuid: string;
  name: string;
  url: string;
  internalUrl?: string;
  logo?: string;
  catelogSyncUuid?: string | null;
  catelogName?: string;
  tags?: string[];
  desc?: string;
  sort: number;
  hide: boolean;
  shortCode?: string;
  openMode?: OpenMode;
  updatedAt: string;
  deleted?: boolean;
}

export interface SyncPushRequest {
  clientId: string;
  baseRevision: number;
  conflictPolicy: ConflictPolicy;
  catelogs: SyncCatelogMutation[];
  tools: SyncToolMutation[];
}

export interface SyncConflict {
  entityType: 'tool' | 'catelog';
  syncUuid: string;
  name: string;
  resolution: 'server_kept' | 'client_applied' | 'merged';
  reason: string;
}

export interface SyncPushResponse {
  revision: number;
  serverTime: string;
  appliedCatelogs: number;
  appliedTools: number;
  deletedCatelogs: number;
  deletedTools: number;
  conflicts: SyncConflict[];
}

// --- Design System Metadata ---

export interface DesignSystemManifest {
  schemaVersion: 'van-nav-design-system/v1';
  id: string;
  name: string;
  tagline: string;
  description: string;
  layout: 'topnav' | 'sidebar';
  files: {
    design: string;
    tokens: string;
  };
  preview: {
    lightBg: string;
    lightAccent: string;
    darkBg: string;
    darkAccent: string;
  };
}
