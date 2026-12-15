import type {
  Catelog,
  ConflictPolicy,
  SyncCatelogMutation,
  SyncDirection,
  SyncPullResponse,
  SyncToolMutation,
  Tool,
} from './types.ts';

export interface LocalBookmarkFolder {
  browserId: string;
  syncUuid: string;
  name: string;
  parentSyncUuid: string | null;
  sort: number;
  updatedAt: string;
}

export interface LocalBookmarkLeaf {
  browserId: string;
  syncUuid: string;
  name: string;
  url: string;
  folderSyncUuid: string | null;
  folderName: string;
  sort: number;
  updatedAt: string;
}

export interface SyncSnapshot {
  revision: number;
  folderHashes: Record<string, string>; // syncUuid -> hash
  toolHashes: Record<string, string>; // syncUuid -> hash
}

export interface LocalApplyAction {
  type:
    | 'create_folder'
    | 'update_folder'
    | 'delete_folder'
    | 'create_bookmark'
    | 'update_bookmark'
    | 'delete_bookmark';
  syncUuid: string;
  browserId?: string;
  payload?: {
    name?: string;
    url?: string;
    parentSyncUuid?: string | null;
    folderSyncUuid?: string | null;
    sort?: number;
  };
}

export interface ReconcilePlan {
  pushCatelogs: SyncCatelogMutation[];
  pushTools: SyncToolMutation[];
  localActions: LocalApplyAction[];
  nextSnapshot: SyncSnapshot;
  summary: {
    toPushFolders: number;
    toPushBookmarks: number;
    toPullFolders: number;
    toPullBookmarks: number;
    toDeleteLocal: number;
    toDeleteRemote: number;
  };
}

export function hashFolder(name: string, parentSyncUuid: string | null, sort: number): string {
  return `${name}|${parentSyncUuid ?? ''}|${sort}`;
}

export function hashBookmark(
  name: string,
  url: string,
  folderSyncUuid: string | null,
  sort: number,
): string {
  return `${name}|${url}|${folderSyncUuid ?? ''}|${sort}`;
}

/**
 * Pure three-way reconciliation planner comparing:
 * 1. Last synced snapshot (`base`)
 * 2. Current local browser bookmark tree (`localFolders`, `localBookmarks`)
 * 3. Current remote Van Nav state (`remote`)
 *
 * Produces deterministic push mutations for Van Nav and local apply actions for the browser.
 */
export function planBookmarkSync(params: {
  direction: SyncDirection;
  conflictPolicy: ConflictPolicy;
  base: SyncSnapshot;
  localFolders: LocalBookmarkFolder[];
  localBookmarks: LocalBookmarkLeaf[];
  remote: SyncPullResponse;
}): ReconcilePlan {
  const { direction, conflictPolicy, base, localFolders, localBookmarks, remote } = params;

  const pushCatelogs: SyncCatelogMutation[] = [];
  const pushTools: SyncToolMutation[] = [];
  const localActions: LocalApplyAction[] = [];

  const remoteCatById = new Map<number, Catelog>(remote.catelogs.map((c) => [c.id, c]));
  const remoteCatByUuid = new Map<string, Catelog>(remote.catelogs.map((c) => [c.syncUuid, c]));
  const remoteToolByUuid = new Map<string, Tool>(remote.tools.map((t) => [t.syncUuid, t]));

  const remoteDeletedCatUuids = new Set(
    remote.tombstones
      .filter((t) => t.entityType === 'catelog')
      .map((t) => t.syncUuid),
  );
  const remoteDeletedToolUuids = new Set(
    remote.tombstones
      .filter((t) => t.entityType === 'tool')
      .map((t) => t.syncUuid),
  );

  const localFolderByUuid = new Map(localFolders.map((f) => [f.syncUuid, f]));
  const localBookmarkByUuid = new Map(localBookmarks.map((b) => [b.syncUuid, b]));

  const nextFolderHashes: Record<string, string> = {};
  const nextToolHashes: Record<string, string> = {};

  let toPushFolders = 0;
  let toPushBookmarks = 0;
  let toPullFolders = 0;
  let toPullBookmarks = 0;
  let toDeleteLocal = 0;
  let toDeleteRemote = 0;

  // --- 1. Reconcile Folders <-> Catelogs ---
  const allFolderUuids = new Set<string>([
    ...Object.keys(base.folderHashes),
    ...localFolderByUuid.keys(),
    ...remoteCatByUuid.keys(),
  ]);

  for (const uuid of allFolderUuids) {
    const baseHash = base.folderHashes[uuid];
    const local = localFolderByUuid.get(uuid);
    const remoteCat = remoteCatByUuid.get(uuid);

    const localHash = local ? hashFolder(local.name, local.parentSyncUuid, local.sort) : undefined;
    const remoteParentUuid =
      remoteCat?.parentId ? remoteCatById.get(remoteCat.parentId)?.syncUuid ?? null : null;
    const remoteHash = remoteCat
      ? hashFolder(remoteCat.name, remoteParentUuid, remoteCat.sort)
      : undefined;

    if (local && remoteCat) {
      const localChanged = localHash !== baseHash;
      const remoteChanged = remoteHash !== baseHash;

      if (!localChanged && !remoteChanged) {
        nextFolderHashes[uuid] = localHash!;
      } else if (localChanged && !remoteChanged) {
        if (direction !== 'pull_only') {
          pushCatelogs.push({
            syncUuid: uuid,
            name: local.name,
            parentSyncUuid: local.parentSyncUuid,
            sort: local.sort,
            hide: remoteCat.hide,
            updatedAt: local.updatedAt,
          });
          toPushFolders++;
          nextFolderHashes[uuid] = localHash!;
        } else {
          localActions.push({
            type: 'update_folder',
            syncUuid: uuid,
            browserId: local.browserId,
            payload: { name: remoteCat.name, parentSyncUuid: remoteParentUuid, sort: remoteCat.sort },
          });
          toPullFolders++;
          nextFolderHashes[uuid] = remoteHash!;
        }
      } else if (!localChanged && remoteChanged) {
        if (direction !== 'push_only') {
          localActions.push({
            type: 'update_folder',
            syncUuid: uuid,
            browserId: local.browserId,
            payload: { name: remoteCat.name, parentSyncUuid: remoteParentUuid, sort: remoteCat.sort },
          });
          toPullFolders++;
          nextFolderHashes[uuid] = remoteHash!;
        } else {
          nextFolderHashes[uuid] = localHash!;
        }
      } else {
        // Both modified: resolve via conflictPolicy
        const preferLocal = resolveWinner(local.updatedAt, remoteCat.updatedAt, conflictPolicy, direction);
        if (preferLocal) {
          pushCatelogs.push({
            syncUuid: uuid,
            name: local.name,
            parentSyncUuid: local.parentSyncUuid,
            sort: local.sort,
            hide: remoteCat.hide,
            updatedAt: local.updatedAt,
          });
          toPushFolders++;
          nextFolderHashes[uuid] = localHash!;
        } else {
          localActions.push({
            type: 'update_folder',
            syncUuid: uuid,
            browserId: local.browserId,
            payload: { name: remoteCat.name, parentSyncUuid: remoteParentUuid, sort: remoteCat.sort },
          });
          toPullFolders++;
          nextFolderHashes[uuid] = remoteHash!;
        }
      }
    } else if (local && !remoteCat) {
      const deletedRemotely = remoteDeletedCatUuids.has(uuid);
      // A missing row can also mean an incomplete response or a restored database.
      if (baseHash && !deletedRemotely && direction !== 'push_only') {
        nextFolderHashes[uuid] = baseHash;
        continue;
      }
      if (deletedRemotely && direction !== 'push_only' && conflictPolicy !== 'client_wins') {
        localActions.push({ type: 'delete_folder', syncUuid: uuid, browserId: local.browserId });
        toDeleteLocal++;
      } else if (direction !== 'pull_only') {
        pushCatelogs.push({
          syncUuid: uuid,
          name: local.name,
          parentSyncUuid: local.parentSyncUuid,
          sort: local.sort,
          hide: false,
          updatedAt: local.updatedAt,
        });
        toPushFolders++;
        nextFolderHashes[uuid] = localHash!;
      }
    } else if (!local && remoteCat) {
      const deletedLocally = Boolean(baseHash);
      if (deletedLocally && direction !== 'pull_only' && conflictPolicy !== 'server_wins') {
        pushCatelogs.push({
          syncUuid: uuid,
          name: remoteCat.name,
          parentSyncUuid: remoteParentUuid,
          sort: remoteCat.sort,
          hide: remoteCat.hide,
          updatedAt: new Date().toISOString(),
          deleted: true,
        });
        toDeleteRemote++;
      } else if (direction !== 'push_only') {
        localActions.push({
          type: 'create_folder',
          syncUuid: uuid,
          payload: { name: remoteCat.name, parentSyncUuid: remoteParentUuid, sort: remoteCat.sort },
        });
        toPullFolders++;
        nextFolderHashes[uuid] = remoteHash!;
      }
    }
  }

  // --- 2. Reconcile Bookmarks <-> Tools ---
  const allToolUuids = new Set<string>([
    ...Object.keys(base.toolHashes),
    ...localBookmarkByUuid.keys(),
    ...remoteToolByUuid.keys(),
  ]);

  for (const uuid of allToolUuids) {
    const baseHash = base.toolHashes[uuid];
    const local = localBookmarkByUuid.get(uuid);
    const remoteTool = remoteToolByUuid.get(uuid);

    const localHash = local
      ? hashBookmark(local.name, local.url, local.folderSyncUuid, local.sort)
      : undefined;
    const remoteFolderUuid =
      remoteTool?.catelogId
        ? remoteCatById.get(remoteTool.catelogId)?.syncUuid ?? null
        : remoteTool?.catelog
          ? remote.catelogs.find((c) => c.name === remoteTool.catelog)?.syncUuid ?? null
          : null;
    const remoteHash = remoteTool
      ? hashBookmark(remoteTool.name, remoteTool.url, remoteFolderUuid, remoteTool.sort)
      : undefined;

    if (local && remoteTool) {
      const localChanged = localHash !== baseHash;
      const remoteChanged = remoteHash !== baseHash;

      if (!localChanged && !remoteChanged) {
        nextToolHashes[uuid] = localHash!;
      } else if (localChanged && !remoteChanged) {
        if (direction !== 'pull_only') {
          pushTools.push({
            syncUuid: uuid,
            name: local.name,
            url: local.url,
            catelogSyncUuid: local.folderSyncUuid,
            catelogName: local.folderName,
            sort: local.sort,
            hide: remoteTool.hide,
            tags: remoteTool.tags,
            updatedAt: local.updatedAt,
          });
          toPushBookmarks++;
          nextToolHashes[uuid] = localHash!;
        } else {
          localActions.push({
            type: 'update_bookmark',
            syncUuid: uuid,
            browserId: local.browserId,
            payload: {
              name: remoteTool.name,
              url: remoteTool.url,
              folderSyncUuid: remoteFolderUuid,
              sort: remoteTool.sort,
            },
          });
          toPullBookmarks++;
          nextToolHashes[uuid] = remoteHash!;
        }
      } else if (!localChanged && remoteChanged) {
        if (direction !== 'push_only') {
          localActions.push({
            type: 'update_bookmark',
            syncUuid: uuid,
            browserId: local.browserId,
            payload: {
              name: remoteTool.name,
              url: remoteTool.url,
              folderSyncUuid: remoteFolderUuid,
              sort: remoteTool.sort,
            },
          });
          toPullBookmarks++;
          nextToolHashes[uuid] = remoteHash!;
        } else {
          nextToolHashes[uuid] = localHash!;
        }
      } else {
        const preferLocal = resolveWinner(local.updatedAt, remoteTool.updatedAt, conflictPolicy, direction);
        if (preferLocal) {
          pushTools.push({
            syncUuid: uuid,
            name: local.name,
            url: local.url,
            catelogSyncUuid: local.folderSyncUuid,
            catelogName: local.folderName,
            sort: local.sort,
            hide: remoteTool.hide,
            tags: remoteTool.tags,
            updatedAt: local.updatedAt,
          });
          toPushBookmarks++;
          nextToolHashes[uuid] = localHash!;
        } else {
          localActions.push({
            type: 'update_bookmark',
            syncUuid: uuid,
            browserId: local.browserId,
            payload: {
              name: remoteTool.name,
              url: remoteTool.url,
              folderSyncUuid: remoteFolderUuid,
              sort: remoteTool.sort,
            },
          });
          toPullBookmarks++;
          nextToolHashes[uuid] = remoteHash!;
        }
      }
    } else if (local && !remoteTool) {
      const deletedRemotely = remoteDeletedToolUuids.has(uuid);
      // A missing row can also mean an incomplete response or a restored database.
      if (baseHash && !deletedRemotely && direction !== 'push_only') {
        nextToolHashes[uuid] = baseHash;
        continue;
      }
      if (deletedRemotely && direction !== 'push_only' && conflictPolicy !== 'client_wins') {
        localActions.push({ type: 'delete_bookmark', syncUuid: uuid, browserId: local.browserId });
        toDeleteLocal++;
      } else if (direction !== 'pull_only') {
        pushTools.push({
          syncUuid: uuid,
          name: local.name,
          url: local.url,
          catelogSyncUuid: local.folderSyncUuid,
          catelogName: local.folderName,
          sort: local.sort,
          hide: false,
          updatedAt: local.updatedAt,
        });
        toPushBookmarks++;
        nextToolHashes[uuid] = localHash!;
      }
    } else if (!local && remoteTool) {
      const deletedLocally = Boolean(baseHash);
      if (deletedLocally && direction !== 'pull_only' && conflictPolicy !== 'server_wins') {
        pushTools.push({
          syncUuid: uuid,
          name: remoteTool.name,
          url: remoteTool.url,
          catelogSyncUuid: remoteFolderUuid,
          catelogName: remoteTool.catelog,
          sort: remoteTool.sort,
          hide: remoteTool.hide,
          updatedAt: new Date().toISOString(),
          deleted: true,
        });
        toDeleteRemote++;
      } else if (direction !== 'push_only') {
        localActions.push({
          type: 'create_bookmark',
          syncUuid: uuid,
          payload: {
            name: remoteTool.name,
            url: remoteTool.url,
            folderSyncUuid: remoteFolderUuid,
            sort: remoteTool.sort,
          },
        });
        toPullBookmarks++;
        nextToolHashes[uuid] = remoteHash!;
      }
    }
  }

  return {
    pushCatelogs,
    pushTools,
    localActions,
    nextSnapshot: {
      revision: remote.revision,
      folderHashes: nextFolderHashes,
      toolHashes: nextToolHashes,
    },
    summary: {
      toPushFolders,
      toPushBookmarks,
      toPullFolders,
      toPullBookmarks,
      toDeleteLocal,
      toDeleteRemote,
    },
  };
}

function resolveWinner(
  localUpdatedAt: string,
  remoteUpdatedAt: string,
  policy: ConflictPolicy,
  direction: SyncDirection,
): boolean {
  if (direction === 'push_only') return true;
  if (direction === 'pull_only') return false;
  if (policy === 'client_wins') return true;
  if (policy === 'server_wins') return false;
  // newest_wins / merge fallback compares timestamps
  return Date.parse(localUpdatedAt || '0') > Date.parse(remoteUpdatedAt || '0');
}
