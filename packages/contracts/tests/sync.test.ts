import { describe, expect, it } from 'vitest';
import { hashBookmark, hashFolder, planBookmarkSync } from '../src/sync.ts';
import type { SyncPullResponse } from '../src/types.ts';

describe('planBookmarkSync (three-way reconciliation)', () => {
  it('pushes new local bookmarks and pulls new remote bookmarks cleanly', () => {
    const remote: SyncPullResponse = {
      revision: 5,
      serverTime: '2026-12-13T10:00:00Z',
      catelogs: [
        {
          id: 1,
          syncUuid: 'cat-remote-1',
          name: 'Remote Folder',
          parentId: null,
          sort: 0,
          hide: false,
          updatedAt: '2026-12-13T09:00:00Z',
          revision: 5,
        },
      ],
      tools: [
        {
          id: 10,
          syncUuid: 'tool-remote-1',
          name: 'Remote Link',
          url: 'https://remote.example.com',
          internalUrl: '',
          logo: '',
          catelog: 'Remote Folder',
          catelogId: 1,
          tags: [],
          desc: '',
          sort: 0,
          hide: false,
          shortCode: '',
          openMode: 'default',
          updatedAt: '2026-12-13T09:00:00Z',
          revision: 5,
        },
      ],
      tombstones: [],
    };

    const plan = planBookmarkSync({
      direction: 'bidirectional',
      conflictPolicy: 'newest_wins',
      base: { revision: 0, folderHashes: {}, toolHashes: {} },
      localFolders: [
        {
          browserId: 'bf-1',
          syncUuid: 'cat-local-1',
          name: 'Local Folder',
          parentSyncUuid: null,
          sort: 0,
          updatedAt: '2026-12-13T10:00:00Z',
        },
      ],
      localBookmarks: [
        {
          browserId: 'bb-1',
          syncUuid: 'tool-local-1',
          name: 'Local Link',
          url: 'https://local.example.com',
          folderSyncUuid: 'cat-local-1',
          folderName: 'Local Folder',
          sort: 0,
          updatedAt: '2026-12-13T10:00:00Z',
        },
      ],
      remote,
    });

    expect(plan.summary.toPushFolders).toBe(1);
    expect(plan.summary.toPushBookmarks).toBe(1);
    expect(plan.summary.toPullFolders).toBe(1);
    expect(plan.summary.toPullBookmarks).toBe(1);
    expect(plan.pushCatelogs[0].syncUuid).toBe('cat-local-1');
    expect(plan.pushTools[0].syncUuid).toBe('tool-local-1');
    expect(plan.localActions.map((a) => a.type)).toEqual(['create_folder', 'create_bookmark']);
  });

  it('propagates remote tombstones as local deletes and honors conflict policies', () => {
    const baseFolderHash = hashFolder('Work', null, 0);
    const baseToolHash = hashBookmark('Old Name', 'https://a.com', 'cat-1', 0);

    const remote: SyncPullResponse = {
      revision: 8,
      serverTime: '2026-12-13T12:00:00Z',
      catelogs: [
        {
          id: 1,
          syncUuid: 'cat-1',
          name: 'Work',
          parentId: null,
          sort: 0,
          hide: false,
          updatedAt: '2026-12-13T08:00:00Z',
          revision: 6,
        },
      ],
      tools: [
        {
          id: 2,
          syncUuid: 'tool-conflict',
          name: 'Server Renamed',
          url: 'https://a.com',
          internalUrl: '',
          logo: '',
          catelog: 'Work',
          catelogId: 1,
          tags: [],
          desc: '',
          sort: 0,
          hide: false,
          shortCode: '',
          openMode: 'default',
          updatedAt: '2026-12-13T11:00:00Z',
          revision: 8,
        },
      ],
      tombstones: [
        {
          entityType: 'tool',
          syncUuid: 'tool-deleted',
          deletedAt: '2026-12-13T11:30:00Z',
          revision: 8,
        },
      ],
    };

    const plan = planBookmarkSync({
      direction: 'bidirectional',
      conflictPolicy: 'server_wins',
      base: {
        revision: 5,
        folderHashes: { 'cat-1': baseFolderHash },
        toolHashes: {
          'tool-conflict': baseToolHash,
          'tool-deleted': hashBookmark('Gone', 'https://gone.com', 'cat-1', 1),
        },
      },
      localFolders: [
        {
          browserId: 'bf-1',
          syncUuid: 'cat-1',
          name: 'Work',
          parentSyncUuid: null,
          sort: 0,
          updatedAt: '2026-12-13T08:00:00Z',
        },
      ],
      localBookmarks: [
        {
          browserId: 'bb-1',
          syncUuid: 'tool-conflict',
          name: 'Local Renamed Later',
          url: 'https://a.com',
          folderSyncUuid: 'cat-1',
          folderName: 'Work',
          sort: 0,
          updatedAt: '2026-12-13T12:00:00Z',
        },
        {
          browserId: 'bb-2',
          syncUuid: 'tool-deleted',
          name: 'Gone',
          url: 'https://gone.com',
          folderSyncUuid: 'cat-1',
          folderName: 'Work',
          sort: 1,
          updatedAt: '2026-12-13T08:00:00Z',
        },
      ],
      remote,
    });

    expect(plan.summary.toDeleteLocal).toBe(1);
    expect(plan.localActions).toContainEqual({
      type: 'delete_bookmark',
      syncUuid: 'tool-deleted',
      browserId: 'bb-2',
    });
    expect(plan.localActions).toContainEqual(
      expect.objectContaining({
        type: 'update_bookmark',
        syncUuid: 'tool-conflict',
        payload: expect.objectContaining({ name: 'Server Renamed' }),
      }),
    );
  });
});

it('keeps local items when the server omits them without a deletion record', () => {
  const updatedAt = '2026-12-15T12:00:00Z';
  const base = {
    revision: 2,
    folderHashes: { a: hashFolder('Docs', null, 0) },
    toolHashes: { b: hashBookmark('Doc', 'https://example.org', 'a', 0) },
  };
  const plan = planBookmarkSync({
    direction: 'bidirectional', conflictPolicy: 'newest_wins', base,
    localFolders: [{ browserId: '1', syncUuid: 'a', name: 'Docs', parentSyncUuid: null, sort: 0, updatedAt }],
    localBookmarks: [{ browserId: '2', syncUuid: 'b', name: 'Doc', url: 'https://example.org',
      folderName: 'Docs', folderSyncUuid: 'a', sort: 0, updatedAt }],
    remote: { revision: 3, serverTime: updatedAt, catelogs: [], tools: [], tombstones: [] },
  });
  expect(plan.localActions).toEqual([]);
  expect(plan.pushCatelogs).toEqual([]);
  expect(plan.pushTools).toEqual([]);
  expect(plan.nextSnapshot).toEqual({ ...base, revision: 3 });
});
