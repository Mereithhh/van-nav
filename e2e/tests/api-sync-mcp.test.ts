import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startIsolatedVanNav, type RunningVanNav } from '../lib/server.ts';

describe('Van Nav v3 Black-Box E2E (Real Binary)', () => {
  let srv: RunningVanNav;

  beforeAll(async () => {
    srv = await startIsolatedVanNav();
  });

  afterAll(async () => {
    await srv?.stop();
  });

  it('[P0] supports nested categories, multi-tags, and external/internal shortlink redirects', async () => {
    const parent = await srv.client.addCatelog({ name: '平台研发', sort: 1 });
    const child = await srv.client.addCatelog({
      name: '可观测性',
      parentId: parent.id,
      sort: 1,
    });

    await srv.client.addTool({
      name: 'Prometheus',
      url: 'https://prom.example.com',
      internalUrl: 'http://10.10.0.8:9090',
      catelogId: child.id,
      catelog: '可观测性',
      tags: ['监控', 'SRE'],
      shortCode: 'prom',
      openMode: 'iframe',
    });

    const pub = await srv.client.getPublicData();
    expect(pub.catelogs.some((c) => c.id === child.id && c.parentId === parent.id)).toBe(true);
    expect(pub.tags).toEqual(['SRE', '监控']);

    const extRedir = await fetch(`${srv.baseUrl}/s/prom`, { redirect: 'manual' });
    expect(extRedir.status).toBe(302);
    expect(extRedir.headers.get('location')).toBe('https://prom.example.com');

    const intRedir = await fetch(`${srv.baseUrl}/s/prom?mode=internal`, { redirect: 'manual' });
    expect(intRedir.status).toBe(302);
    expect(intRedir.headers.get('location')).toBe('http://10.10.0.8:9090');
  });

  it('[P0] imports & exports Netscape HTML bookmarks preserving folder trees', async () => {
    const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3>Bookmarks Bar</H3>
  <DL><p>
    <DT><H3>Design</H3>
    <DL><p>
      <DT><H3>Systems</H3>
      <DL><p>
        <DT><A HREF="https://open-design.example.com" TAGS="design,tokens">OpenDesign</A>
      </DL><p>
    </DL><p>
  </DL><p>
</DL><p>`;

    const imp = await srv.client.importBookmarksHtml({ html, dedupeByUrl: true });
    expect(imp.importedTools).toBe(1);
    expect(imp.createdCatelogs).toBe(2);

    const exported = await srv.client.exportBookmarksHtml();
    expect(exported).toContain('https://open-design.example.com');
    expect(exported).toContain('<H3>Systems</H3>');
  });

  it('[P0] reconciles two-way bookmark sync mutations, conflicts, and tombstones', async () => {
    const pull1 = await srv.client.pullSync(0);
    const folderUuid = 'e2e-folder-uuid-1';
    const toolUuid = 'e2e-tool-uuid-1';

    const push1 = await srv.client.pushSync({
      clientId: 'e2e-browser',
      baseRevision: pull1.revision,
      conflictPolicy: 'newest_wins',
      catelogs: [
        {
          syncUuid: folderUuid,
          name: 'SyncedFolder',
          sort: 1,
          hide: false,
          updatedAt: new Date().toISOString(),
        },
      ],
      tools: [
        {
          syncUuid: toolUuid,
          name: 'Browser Bookmark',
          url: 'https://sync.example.com',
          catelogSyncUuid: folderUuid,
          catelogName: 'SyncedFolder',
          tags: ['sync'],
          sort: 1,
          hide: false,
          updatedAt: new Date().toISOString(),
        },
      ],
    });
    expect(push1.appliedCatelogs).toBe(1);
    expect(push1.appliedTools).toBe(1);
    expect(push1.revision).toBeGreaterThan(pull1.revision);

    // Delete on server and verify tombstone appears in subsequent pull
    const pull2 = await srv.client.pullSync(0);
    const syncedTool = pull2.tools.find((t) => t.syncUuid === toolUuid);
    expect(syncedTool).toBeDefined();
    await srv.client.deleteTool(syncedTool!.id);

    const pull3 = await srv.client.pullSync(push1.revision);
    expect(
      pull3.tombstones.some((tb) => tb.entityType === 'tool' && tb.syncUuid === toolUuid),
    ).toBe(true);
  });

  it('[P1] serves 10 MCP tools over Streamable HTTP and enforces custom admin path 404 gate', async () => {
    const tk = await srv.client.addApiToken('e2e-mcp');
    const tokenVal = tk.Value || tk.value;

    const mcpResp = await fetch(`${srv.baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenVal}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(mcpResp.status).toBe(200);
    const mcpJson = (await mcpResp.json()) as { result: { tools: Array<{ name: string }> } };
    expect(mcpJson.result.tools).toHaveLength(10);

    // Custom admin path gate (#71)
    const isolated = await startIsolatedVanNav({ adminPath: '/vault-99' });
    try {
      const legacyAdmin = await fetch(`${isolated.baseUrl}/admin`);
      expect(legacyAdmin.status).toBe(404);
      const customAdmin = await fetch(`${isolated.baseUrl}/vault-99/tools`);
      expect(customAdmin.status).toBe(200);
    } finally {
      await isolated.stop();
    }
  });

  it('[P0] shows guests only category branches with visible bookmarks (#130)', async () => {
    const parent = await srv.client.addCatelog({ name: 'Public parent' });
    const child = await srv.client.addCatelog({ name: 'Nested', parentId: parent.id });
    const empty = await srv.client.addCatelog({ name: 'Empty', parentId: parent.id });
    await srv.client.addTool({
      name: 'Hidden parent link', url: 'https://a.example.org', catelogId: parent.id, hide: true,
    });
    const link = { name: 'Nested link', url: 'https://b.example.org', catelogId: child.id };
    const { id } = await srv.client.addTool({ ...link, hide: true });
    const branch = [parent.id, child.id, empty.id];
    const guestIds = async () => {
      const { data } = await fetch(srv.baseUrl + '/api/').then((res) => res.json());
      return data.catelogs.map((c: { id: number }) => c.id).filter((id: number) => branch.includes(id));
    };
    expect(await guestIds()).toEqual([]);
    expect((await srv.client.getAdminAll()).catelogs.map((c) => c.id)).toEqual(expect.arrayContaining(branch));
    await srv.client.updateTool({ ...link, id, hide: false });
    expect(await guestIds()).toEqual([parent.id, child.id]);
    await srv.client.updateTool({ ...link, id, hide: true });
    expect(await guestIds()).toEqual([]);
  });

  it('[P0] preserves privacy and valid references when deleting a hidden category', async () => {
    const parent = await srv.client.addCatelog({ name: 'Private', hide: true });
    const nested = await srv.client.addCatelog({ name: 'Child', parentId: parent.id });
    const direct = await srv.client.addTool({
      name: 'Private link', url: 'https://private.example.org', catelogId: parent.id,
    });
    await srv.client.deleteCatelog(parent.id);
    const data = await srv.client.getAdminAll();
    expect(data.catelogs.find((c) => c.id === nested.id)).toMatchObject({ parentId: null, hide: true });
    expect(data.tools.find((t) => t.id === direct.id)).toMatchObject({ catelogId: null, catelog: '', hide: true });
    const guest = await fetch(srv.baseUrl + '/api/').then((res) => res.json());
    expect(guest.data.catelogs.map((c: { id: number }) => c.id)).not.toContain(nested.id);
    expect(guest.data.tools.map((t: { id: number }) => t.id)).not.toContain(direct.id);
  });
});
