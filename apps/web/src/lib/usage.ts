import type { Tool } from '@van-nav/contracts';

const STORAGE_KEY = 'vn_tool_usage_v1';

export interface ToolUsageEntry {
  count: number;
  lastUsed: number;
}

export type ToolUsageMap = Record<number, ToolUsageEntry>;

export function loadToolUsage(): ToolUsageMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ToolUsageEntry>;
    const out: ToolUsageMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      const id = Number(k);
      if (Number.isFinite(id) && v && typeof v.count === 'number' && v.count > 0) {
        out[id] = { count: v.count, lastUsed: Number(v.lastUsed) || 0 };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function recordToolUsage(toolId: number): ToolUsageMap {
  const map = loadToolUsage();
  const prev = map[toolId];
  map[toolId] = {
    count: (prev?.count || 0) + 1,
    lastUsed: Date.now(),
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors in private browsing mode
  }
  return map;
}

export function clearToolUsage(): ToolUsageMap {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  return {};
}

export function getFrequentTools(tools: Tool[], usage: ToolUsageMap, limit = 6): Tool[] {
  const ranked = tools
    .filter((t) => usage[t.id] && usage[t.id].count > 0)
    .sort((a, b) => {
      const ua = usage[a.id];
      const ub = usage[b.id];
      if (ub.count !== ua.count) return ub.count - ua.count;
      return ub.lastUsed - ua.lastUsed;
    });
  return ranked.slice(0, limit);
}
