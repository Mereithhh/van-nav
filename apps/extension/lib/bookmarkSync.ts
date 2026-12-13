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

async function ensureSyncRootFolder(folderName: string): Promise<string> {
  const barId = await findBookmarkBarId();
  const children = await browser.bookmarks.getChildren(barId);
  const existing = children.find((c) => !c.url && c.title === folderName);
  if (existing) return existing.id;

  const created = await browser.bookmarks.create({
    parentId: barId,
    title: folderName,
  });
  return created.id;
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

  // Match unmapped local items to existing remote items by name/URL on first sync so we don't duplicate
  const remoteCatByName = new Map(remote.catelogs.map((c) => [c.name.toLowerCase(), c.syncUuid]));
  const remoteToolByUrl = new Map(
    remote.tools.map((t) => [t.url.replace(/\/+$/, '').toLowerCase(), t.syncUuid]),
  );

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
        if (!/^https?:\/\//i.test(node.url)) return;
        let syncUuid = updatedMap[node.id];
        if (!syncUuid) {
          const normUrl = node.url.replace(/\/+$/, '').toLowerCase();
          syncUuid = remoteToolByUrl.get(normUrl) || crypto.randomUUID();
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
          syncUuid = remoteCatByName.get((node.title || '').toLowerCase()) || crypto.randomUUID();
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

  walk(rootNode?.children, null, '');
  return { folders, bookmarks, updatedMap };
}

export interface SyncRunResult {
  plan: ReconcilePlan;
  revision: number;
  applied: boolean;
  summaryText: string;
}

export async function runBookmarkSync(options: { dryRun?: boolean } = {}): Promise<SyncRunResult> {
  const cfg = await getExtensionConfig();
  if (!cfg.baseUrl || !cfg.token) {
    throw new Error('请先在扩展设置中配置 Van Nav 地址与 API Token');
  }

  const client = createClientFromConfig(cfg);
  const store = await getSyncStore();
  const rootFolderId = await ensureSyncRootFolder(cfg.syncRootFolderName || 'VanNav');
  const remote = await client.pullSync(store.snapshot.revision);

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

  applyingSync = true;
  try {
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
    for (let pass = 0; pass < 8 && pendingFolders.length > 0; pass++) {
      const stillPending: typeof pendingFolders = [];
      for (const action of pendingFolders) {
        const parentUuid = action.payload?.parentSyncUuid;
        const parentBrowserId = parentUuid ? uuidToBrowserId[parentUuid] : rootFolderId;
        if (parentUuid && !parentBrowserId && pass < 7) {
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
      pendingFolders.splice(0, pendingFolders.length, ...stillPending);
    }

    // 2b. Update folders
    for (const action of plan.localActions.filter((a) => a.type === 'update_folder')) {
      if (!action.browserId) continue;
      try {
        if (action.payload?.name) {
          await browser.bookmarks.update(action.browserId, { title: action.payload.name });
        }
        const targetParentId = action.payload?.parentSyncUuid
          ? uuidToBrowserId[action.payload.parentSyncUuid] || rootFolderId
          : rootFolderId;
        await browser.bookmarks.move(action.browserId, { parentId: targetParentId });
      } catch {
        // ignore if already moved/removed
      }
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
      try {
        await browser.bookmarks.update(action.browserId, {
          title: action.payload?.name,
          url: action.payload?.url,
        });
        const parentBrowserId = action.payload?.folderSyncUuid
          ? uuidToBrowserId[action.payload.folderSyncUuid] || rootFolderId
          : rootFolderId;
        await browser.bookmarks.move(action.browserId, { parentId: parentBrowserId });
      } catch {
        // ignore
      }
    }

    // 2e. Delete bookmarks first, then empty folders
    for (const action of plan.localActions.filter((a) => a.type === 'delete_bookmark')) {
      if (!action.browserId) continue;
      try {
        await browser.bookmarks.remove(action.browserId);
      } catch {
        // ignore
      }
      delete updatedMap[action.browserId];
    }

    for (const action of plan.localActions.filter((a) => a.type === 'delete_folder')) {
      if (!action.browserId) continue;
      try {
        await browser.bookmarks.removeTree(action.browserId);
      } catch {
        // ignore
      }
      delete updatedMap[action.browserId];
    }

    plan.nextSnapshot.revision = nextRevision;
    await saveSyncStore({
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
  } catch (err) {
    await saveExtensionConfig({
      lastSyncError: (err as Error).message,
    });
    throw err;
  } finally {
    applyingSync = false;
  }
}
