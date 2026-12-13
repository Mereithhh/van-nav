import type { Catelog, ParsedBookmarkItem, Tool } from './types.ts';
import { buildCatelogTree } from './tree.ts';

const ROOT_FOLDER_NOISE = new Set([
  'bookmarks bar',
  'bookmarks toolbar',
  'bookmarks menu',
  'other bookmarks',
  'favorites bar',
  'favorites',
  '书签栏',
  '收藏夹栏',
  '其他书签',
  '菜单栏书签',
]);

function decodeEntities(input: string): string {
  return input
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'");
}

function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Pure Netscape Bookmark HTML parser (works in browser, extension, and Node without DOM deps).
 * Preserves nested folder hierarchy while stripping browser-specific root wrappers like "Bookmarks Bar".
 */
export function parseNetscapeBookmarksHtml(html: string): ParsedBookmarkItem[] {
  const items: ParsedBookmarkItem[] = [];
  const folderStack: string[] = [];
  let pendingFolder: string | null = null;

  const tokenRe = /<(\/?)(dl|h3|a)\b([^>]*)>([^<]*)/gi;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(html)) !== null) {
    const isClosing = match[1] === '/';
    const tag = match[2].toLowerCase();
    const attrs = match[3] || '';
    const text = decodeEntities((match[4] || '').trim());

    if (tag === 'h3' && !isClosing) {
      if (text) {
        pendingFolder = text;
      }
      continue;
    }

    if (tag === 'dl' && !isClosing) {
      if (pendingFolder !== null) {
        folderStack.push(pendingFolder);
        pendingFolder = null;
      }
      continue;
    }

    if (tag === 'dl' && isClosing) {
      if (folderStack.length > 0) {
        folderStack.pop();
      }
      pendingFolder = null;
      continue;
    }

    if (tag === 'a' && !isClosing) {
      const hrefMatch = /href\s*=\s*["']([^"']+)["']/i.exec(attrs);
      if (!hrefMatch) continue;
      const url = decodeEntities(hrefMatch[1].trim());
      if (!/^https?:\/\//i.test(url)) continue;

      const iconMatch = /icon\s*=\s*["']([^"']+)["']/i.exec(attrs);
      const addDateMatch = /add_date\s*=\s*["'](\d+)["']/i.exec(attrs);
      const tagsMatch = /tags\s*=\s*["']([^"']+)["']/i.exec(attrs);

      const cleanedFolders = folderStack.filter(
        (name, idx) => !(idx === 0 && ROOT_FOLDER_NOISE.has(name.toLowerCase())),
      );

      items.push({
        name: text || url,
        url,
        logo: iconMatch ? decodeEntities(iconMatch[1].trim()) : undefined,
        folderPath: cleanedFolders,
        tags: tagsMatch
          ? tagsMatch[1]
              .split(',')
              .map((t) => decodeEntities(t.trim()))
              .filter(Boolean)
          : undefined,
        addDate: addDateMatch ? Number(addDateMatch[1]) : undefined,
      });
    }
  }

  return items;
}

/**
 * Serializes Van Nav categories & tools into standard Netscape Bookmark HTML (compatible with Chrome/Edge/Firefox/Safari).
 */
export function exportNetscapeBookmarksHtml(
  catelogs: Catelog[],
  tools: Tool[],
  title = 'Van Nav Bookmarks',
): string {
  const tree = buildCatelogTree(catelogs, tools);
  const toolsByCatId = new Map<number, Tool[]>();
  const toolsByCatName = new Map<string, Tool[]>();
  const uncategorized: Tool[] = [];

  const catIds = new Set(catelogs.map((c) => c.id));
  const catNames = new Set(catelogs.map((c) => c.name));

  for (const t of tools) {
    if (t.catelogId && catIds.has(t.catelogId)) {
      const list = toolsByCatId.get(t.catelogId) ?? [];
      list.push(t);
      toolsByCatId.set(t.catelogId, list);
    } else if (t.catelog && catNames.has(t.catelog)) {
      const list = toolsByCatName.get(t.catelog) ?? [];
      list.push(t);
      toolsByCatName.set(t.catelog, list);
    } else {
      uncategorized.push(t);
    }
  }

  const lines: string[] = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    `<TITLE>${escapeHtml(title)}</TITLE>`,
    `<H1>${escapeHtml(title)}</H1>`,
    '<DL><p>',
  ];

  const emitTool = (tool: Tool, indent: string) => {
    const attrs: string[] = [`HREF="${escapeHtml(tool.url)}"`];
    if (tool.logo) {
      attrs.push(`ICON="${escapeHtml(tool.logo)}"`);
    }
    if (tool.tags && tool.tags.length > 0) {
      attrs.push(`TAGS="${escapeHtml(tool.tags.join(','))}"`);
    }
    lines.push(`${indent}<DT><A ${attrs.join(' ')}>${escapeHtml(tool.name)}</A>`);
    if (tool.desc) {
      lines.push(`${indent}<DD>${escapeHtml(tool.desc)}`);
    }
  };

  const emitNodes = (nodes: ReturnType<typeof buildCatelogTree>, depth: number) => {
    const indent = '    '.repeat(depth);
    for (const node of nodes) {
      lines.push(`${indent}<DT><H3>${escapeHtml(node.name)}</H3>`);
      lines.push(`${indent}<DL><p>`);
      const directTools = [
        ...(toolsByCatId.get(node.id) ?? []),
        ...(toolsByCatName.get(node.name) ?? []).filter((t) => !t.catelogId),
      ];
      for (const tool of directTools) {
        emitTool(tool, `${indent}    `);
      }
      if (node.children.length > 0) {
        emitNodes(node.children, depth + 1);
      }
      lines.push(`${indent}</DL><p>`);
    }
  };

  emitNodes(tree, 1);
  for (const tool of uncategorized) {
    emitTool(tool, '    ');
  }
  lines.push('</DL><p>');
  return lines.join('\n') + '\n';
}
