import pinyin from 'pinyin-match';
import type { Tool } from '@van-nav/contracts';

export function matchText(source: string | undefined, query: string): boolean {
  if (!source || !query) return false;
  const src = source.toLowerCase();
  const q = query.toLowerCase();
  if (src.includes(q)) return true;
  return Boolean(pinyin.match(src, q));
}

export function matchTool(tool: Tool, rawQuery: string): boolean {
  const q = rawQuery.trim();
  if (!q) return true;
  if (matchText(tool.name, q)) return true;
  if (matchText(tool.desc, q)) return true;
  if (matchText(tool.url, q)) return true;
  if (matchText(tool.internalUrl, q)) return true;
  if (matchText(tool.catelog, q)) return true;
  if (matchText(tool.shortCode, q)) return true;
  if (tool.tags?.some((tag) => matchText(tag, q))) return true;
  return false;
}
