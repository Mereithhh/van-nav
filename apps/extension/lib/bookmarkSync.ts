import {
  planBookmarkSync,
  type LocalBookmarkFolder,
  type LocalBookmarkLeaf,
  type ReconcilePlan,
  type SyncPullResponse,
} from '@van-nav/contracts';
import {
  createClientFromConfig,
  getExtensionConfig,
  getSyncStore,
  saveExtensionConfig,
  saveSyncStore,
} from './storage.ts';

let applyingSync = false;

export function isApplyingBookmarkSync(): boolean {
  return applyingSync;
}

/**
 * Finds the Bookmarks Bar container across Chrome/Edge ("1"), Firefox ("toolbar_____"), and Safari.
 */
async function findBookmarkBarId(): Promise<string> {
  const tree = await browser.bookmarks.getTree();
  const root = tree[0];
  const children = root?.children ?? [];
  const bar =
    children.find((n) => n.id === '1' || n.id === 'toolbar_____') ||
    children.find((n) => /bar|toolbar|书签栏|收藏夹栏/i.test(n.title || '')) ||
    children[0];
  if (!bar) {
    throw new Error('无法定位浏览器书签栏根节点');
  }
  return bar.id;
}

async function findSyncRoot(barId: string, folderName: string) {
  const children = await browser.bookmarks.getChildren(barId);
  const matches = children.filter((c) => !c.url && c.title === folderName);
  if (matches.length > 1) throw new Error('书签栏存在同名同步目录，请先重命名其中一个');
  return matches[0]?.id || '';
}

async function readLocalTree(
  rootFolderId: string,
  browserToUuid: Record<string, string>,
  remote: SyncPullResponse,
): Promise<{
  folders: LocalBookmarkFolder[];
  bookmarks: LocalBookmarkLeaf[];
  updatedMap: Record<string, string>;
}> {
  const updatedMap: Record<string, string> = { ...browserToUuid };
  const folders: LocalBookmarkFolder[] = [];
  const bookmarks: LocalBookmarkLeaf[] = [];

  if (!rootFolderId) return { folders, bookmarks, updatedMap };

  // Reserve existing bindings and match each new browser item at most once, within its parent.
  const reserved = new Set(Object.values(browserToUuid));
  const candidates = new Map<string, string[]>();
  const byId = new Map(remote.catelogs.map((c) => [c.id, c.syncUuid]));
  const key = (parent: string | null, kind: string, value: string) =>
    JSON.stringify([parent, kind, value]);
  const add = (k: string, uuid: string) => {
    if (!uuid || reserved.has(uuid)) return;
    const list = candidates.get(k) ?? [];
    list.push(uuid);
    candidates.set(k, list);
  };
  const urlKey = (url: string) => {
    try { return new URL(url).href; } catch { return url; }
  };
  for (const c of remote.catelogs) {
    add(key(byId.get(c.parentId ?? 0) ?? null, 'folder', c.name), c.syncUuid);
  }
  for (const t of remote.tools) {
    add(key(byId.get(t.catelogId ?? 0) ?? null, 'url', urlKey(t.url)), t.syncUuid);
  }
  const match = (k: string) => candidates.get(k)?.shift() || crypto.randomUUID();

  const subTree = await browser.bookmarks.getSubTree(rootFolderId);
  const rootNode = subTree[0];

  const walk = (
    children: Browser.bookmarks.BookmarkTreeNode[] | undefined,
    parentSyncUuid: string | null,
    parentFolderName: string,
  ) => {
    if (!children) return;
    children.forEach((node, idx) => {
      const updatedAt = node.dateAdded
        ? new Date(node.dateAdded).toISOString()
        : new Date().toISOString();

      if (node.url) {
        if (!/^https?:\/\//i.test(node.url)) {
          if (updatedMap[node.id]) throw new Error('已同步书签的地址不再是网页链接，请检查后重试');
          return;
        }
        let syncUuid = updatedMap[node.id];
        if (!syncUuid) {
          syncUuid = match(key(parentSyncUuid, 'url', urlKey(node.url)));
          updatedMap[node.id] = syncUuid;
        }
        bookmarks.push({
          browserId: node.id,
          syncUuid,
          name: node.title || node.url,
          url: node.url,
          folderSyncUuid: parentSyncUuid,
          folderName: parentFolderName,
          sort: idx,
          updatedAt,
        });
      } else {
        let syncUuid = updatedMap[node.id];
        if (!syncUuid) {
          syncUuid = match(key(parentSyncUuid, 'folder', node.title));
          updatedMap[node.id] = syncUuid;
        }
        folders.push({
          browserId: node.id,
          syncUuid,
          name: node.title || '未命名文件夹',
          parentSyncUuid,
          sort: idx,
          updatedAt,
        });
        walk(node.children, syncUuid, node.title || '未命名文件夹');
      }
    });
  };

  if (!rootNode?.children) throw new Error('无法读取同步目录，同步已停止');
  walk(rootNode.children, null, '');
  return { folders, bookmarks, updatedMap };
}

export interface SyncRunResult {
  plan: ReconcilePlan;
  revision: number;
  applied: boolean;
  pendingDeletes?: string;
  summaryText: string;
}

interface SyncOptions {
  dryRun?: boolean;
  manual?: boolean;
  confirmedDeletes?: string;
}

let syncRunning = false;

export async function runBookmarkSync(options: SyncOptions = {}): Promise<SyncRunResult> {
  if (syncRunning) throw new Error('同步正在进行，请稍后再试');
  syncRunning = true;
  try {
    return await reconcile(options);
  } catch (err) {
    if (!options.dryRun) await saveExtensionConfig({ lastSyncError: (err as Error).message });
    throw err;
  } finally {
    syncRunning = false;
  }
}

async function reconcile(options: SyncOptions): Promise<SyncRunResult> {
  const cfg = await getExtensionConfig();
  if (!cfg.baseUrl || !cfg.token) {
    throw new Error('请先在扩展设置中配置 Van Nav 地址与 API Token');
  }

  const client = createClientFromConfig(cfg);
  const folderName = cfg.syncRootFolderName.trim();
  if (!folderName) throw new Error('请填写同步目录名');
  const barId = await findBookmarkBarId();
  let rootFolderId = await findSyncRoot(barId, folderName);
  const scopeFor = (id: string) => JSON.stringify([cfg.baseUrl, id]);
  const previous = await getSyncStore();
  // Missing, replaced or legacy unscoped roots have no reliable deletion history.
  const store = rootFolderId && previous.scope === scopeFor(rootFolderId)
    ? previous
    : { snapshot: { revision: 0, folderHashes: {}, toolHashes: {} }, browserToUuid: {} };
  const remote = await client.pullSync(store.snapshot.revision);
  if (!Array.isArray(remote?.tools) || !Array.isArray(remote.catelogs) || !Array.isArray(remote.tombstones)) {
    throw new Error('服务返回的同步数据不完整，未更改书签');
  }
  // The browser tree reader only tracks public HTTP(S) URLs. Creating empty
  // bookmarks for intranet-only entries would turn them into deletions next run.
  remote.tools = remote.tools.filter((tool) => /^https?:\/\//i.test(tool.url));

  const { folders, bookmarks, updatedMap } = await readLocalTree(
    rootFolderId,
    store.browserToUuid,
    remote,
  );

  const plan = planBookmarkSync({
    direction: cfg.syncDirection,
    conflictPolicy: cfg.conflictPolicy,
    base: store.snapshot,
    localFolders: folders,
    localBookmarks: bookmarks,
    remote,
  });

  const s = plan.summary;
  const summaryText = `推送 ${s.toPushFolders} 目录 / ${s.toPushBookmarks} 书签；拉取 ${s.toPullFolders} 目录 / ${s.toPullBookmarks} 书签；清理本地 ${s.toDeleteLocal} / 远程 ${s.toDeleteRemote}`;

  if (options.dryRun) {
    return { plan, revision: remote.revision, applied: false, summaryText };
  }

  if (options.manual && (s.toDeleteLocal || s.toDeleteRemote)) {
    const pendingDeletes = JSON.stringify([
      scopeFor(rootFolderId),
      plan.localActions.filter((a) => a.type.startsWith('delete_')).map((a) => [a.type, a.syncUuid, a.browserId]),
      plan.pushCatelogs.filter((c) => c.deleted).map((c) => c.syncUuid),
      plan.pushTools.filter((t) => t.deleted).map((t) => t.syncUuid),
    ]);
    if (options.confirmedDeletes !== pendingDeletes) {
      return { plan, revision: remote.revision, applied: false, pendingDeletes, summaryText };
    }
  }
  const current = await getExtensionConfig();
  if (current.baseUrl !== cfg.baseUrl || current.token !== cfg.token ||
      current.syncRootFolderName !== cfg.syncRootFolderName || current.syncDirection !== cfg.syncDirection ||
      current.conflictPolicy !== cfg.conflictPolicy || await findSyncRoot(barId, folderName) !== rootFolderId) {
    throw new Error('同步配置或目录已变化，请重新预览');
  }
  applyingSync = true;
  try {
    if (!rootFolderId) {
      rootFolderId = (await browser.bookmarks.create({ parentId: barId, title: folderName })).id;
    }
    let nextRevision = remote.revision;

    // 1. Push local mutations to Van Nav server
    if (plan.pushCatelogs.length > 0 || plan.pushTools.length > 0) {
      const pushRes = await client.pushSync({
        clientId: cfg.clientId,
        baseRevision: store.snapshot.revision,
        conflictPolicy: cfg.conflictPolicy,
        catelogs: plan.pushCatelogs,
        tools: plan.pushTools,
      });
      const acknowledged = pushRes.appliedCatelogs + pushRes.deletedCatelogs +
        pushRes.appliedTools + pushRes.deletedTools;
      if (acknowledged !== plan.pushCatelogs.length + plan.pushTools.length) {
        throw new Error('部分变更未被服务端接受，已停止本地操作，请重新预览');
      }
      nextRevision = pushRes.revision;
    }

    // 2. Apply remote actions to browser bookmarks
    const uuidToBrowserId: Record<string, string> = {};
    for (const [bid, uuid] of Object.entries(updatedMap)) {
      uuidToBrowserId[uuid] = bid;
    }

    // 2a. Create folders (multi-pass so parent folders are created before nested children)
    const folderCreates = plan.localActions.filter((a) => a.type === 'create_folder');
    const pendingFolders = [...folderCreates];
    while (pendingFolders.length) {
      const stillPending: typeof pendingFolders = [];
      for (const action of pendingFolders) {
        const parentUuid = action.payload?.parentSyncUuid;
        const parentBrowserId = parentUuid ? uuidToBrowserId[parentUuid] : rootFolderId;
        if (parentUuid && !parentBrowserId) {
          stillPending.push(action);
          continue;
        }
        const created = await browser.bookmarks.create({
          parentId: parentBrowserId || rootFolderId,
          title: action.payload?.name || '未命名分类',
        });
        updatedMap[created.id] = action.syncUuid;
        uuidToBrowserId[action.syncUuid] = created.id;
      }
      if (stillPending.length === pendingFolders.length) throw new Error('同步分类缺少上级或存在循环引用');
      pendingFolders.splice(0, pendingFolders.length, ...stillPending);
    }

    // 2b. Update folders
    for (const action of plan.localActions.filter((a) => a.type === 'update_folder')) {
      if (!action.browserId) continue;
      if (action.payload?.name) {
        await browser.bookmarks.update(action.browserId, { title: action.payload.name });
      }
      const targetParentId = action.payload?.parentSyncUuid
        ? uuidToBrowserId[action.payload.parentSyncUuid] || rootFolderId
        : rootFolderId;
      await browser.bookmarks.move(action.browserId, { parentId: targetParentId });
    }

    // 2c. Create bookmarks
    for (const action of plan.localActions.filter((a) => a.type === 'create_bookmark')) {
      const parentBrowserId = action.payload?.folderSyncUuid
        ? uuidToBrowserId[action.payload.folderSyncUuid] || rootFolderId
        : rootFolderId;
      const created = await browser.bookmarks.create({
        parentId: parentBrowserId,
        title: action.payload?.name || action.payload?.url || 'Bookmark',
        url: action.payload?.url,
      });
      updatedMap[created.id] = action.syncUuid;
      uuidToBrowserId[action.syncUuid] = created.id;
    }

    // 2d. Update bookmarks
    for (const action of plan.localActions.filter((a) => a.type === 'update_bookmark')) {
      if (!action.browserId) continue;
      await browser.bookmarks.update(action.browserId, {
        title: action.payload?.name,
        url: action.payload?.url,
      });
      const parentBrowserId = action.payload?.folderSyncUuid
        ? uuidToBrowserId[action.payload.folderSyncUuid] || rootFolderId
        : rootFolderId;
      await browser.bookmarks.move(action.browserId, { parentId: parentBrowserId });
    }

    // 2e. Delete bookmarks first, then empty folders
    for (const action of plan.localActions.filter((a) => a.type === 'delete_bookmark')) {
      if (!action.browserId) continue;
      await browser.bookmarks.remove(action.browserId);
      delete updatedMap[action.browserId];
    }

    // readLocalTree records parents first. Never recursively delete untracked content.
    const deletedFolders = new Set(plan.localActions.filter((a) => a.type === 'delete_folder').map((a) => a.browserId));
    for (const { browserId } of folders.reverse()) {
      if (!deletedFolders.has(browserId)) continue;
      if ((await browser.bookmarks.getChildren(browserId)).length) {
        throw new Error('同步目录包含未同步的内容，已保留该目录');
      }
      await browser.bookmarks.remove(browserId);
      delete updatedMap[browserId];
    }

    plan.nextSnapshot.revision = nextRevision;
    await saveSyncStore({
      scope: scopeFor(rootFolderId),
      snapshot: plan.nextSnapshot,
      browserToUuid: updatedMap,
    });
    await saveExtensionConfig({
      lastSyncAt: new Date().toISOString(),
      lastSyncRevision: nextRevision,
      lastSyncSummary: summaryText,
      lastSyncError: '',
    });

    return { plan, revision: nextRevision, applied: true, summaryText };
  } finally {
    applyingSync = false;
  }
}
