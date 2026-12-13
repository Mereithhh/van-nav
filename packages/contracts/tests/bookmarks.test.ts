import { describe, expect, it } from 'vitest';
import { exportNetscapeBookmarksHtml, parseNetscapeBookmarksHtml } from '../src/bookmarks.ts';
import type { Catelog, Tool } from '../src/types.ts';

describe('Netscape Bookmark HTML round-trip', () => {
  it('parses nested Chrome/Firefox bookmarks and strips Bookmarks Bar noise', () => {
    const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
  <DT><H3>Bookmarks Bar</H3>
  <DL><p>
    <DT><H3>Dev</H3>
    <DL><p>
      <DT><H3>Cloud</H3>
      <DL><p>
        <DT><A HREF="https://aws.amazon.com" TAGS="cloud,infra">AWS Console</A>
      </DL><p>
      <DT><A HREF="https://github.com" ICON="https://github.com/favicon.ico">GitHub</A>
      <DT><A HREF="javascript:void(0)">Ignore Bookmarklet</A>
    </DL><p>
  </DL><p>
</DL><p>`;

    const items = parseNetscapeBookmarksHtml(html);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      name: 'AWS Console',
      url: 'https://aws.amazon.com',
      folderPath: ['Dev', 'Cloud'],
      tags: ['cloud', 'infra'],
    });
    expect(items[1]).toMatchObject({
      name: 'GitHub',
      url: 'https://github.com',
      folderPath: ['Dev'],
    });
  });

  it('exports nested categories and tools back to parseable Netscape HTML', () => {
    const catelogs: Catelog[] = [
      { id: 1, syncUuid: 'c1', name: 'Dev', parentId: null, sort: 0, hide: false, updatedAt: '', revision: 1 },
      { id: 2, syncUuid: 'c2', name: 'Cloud', parentId: 1, sort: 0, hide: false, updatedAt: '', revision: 1 },
    ];
    const tools: Tool[] = [
      {
        id: 10,
        syncUuid: 't1',
        name: 'Cloudflare',
        url: 'https://dash.cloudflare.com',
        internalUrl: '',
        logo: 'https://cloudflare.com/favicon.ico',
        catelog: 'Cloud',
        catelogId: 2,
        tags: ['dns', 'edge'],
        desc: 'Edge DNS',
        sort: 0,
        hide: false,
        shortCode: 'cf',
        openMode: 'default',
        updatedAt: '',
        revision: 1,
      },
    ];

    const html = exportNetscapeBookmarksHtml(catelogs, tools);
    const reparsed = parseNetscapeBookmarksHtml(html);
    expect(reparsed).toHaveLength(1);
    expect(reparsed[0].folderPath).toEqual(['Dev', 'Cloud']);
    expect(reparsed[0].tags).toEqual(['dns', 'edge']);
  });
});
