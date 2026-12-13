import { fetchGetEnabledSearchEngines } from "./api";

export interface SearchEngineItem {
  id: number;
  name: string;
  baseUrl: string;
  queryParam: string;
  logo: string;
  sort: number;
  enabled: boolean;
}

const DEFAULT_ENGINES: SearchEngineItem[] = [
  { id: 1, name: "百度", baseUrl: "https://www.baidu.com/s", queryParam: "wd", logo: "baidu.ico", sort: 1, enabled: true },
  { id: 2, name: "Bing", baseUrl: "https://cn.bing.com/search", queryParam: "q", logo: "bing.ico", sort: 2, enabled: true },
  { id: 3, name: "Google", baseUrl: "https://www.google.com/search", queryParam: "q", logo: "google.ico", sort: 3, enabled: true },
];

let cachedEngines: SearchEngineItem[] | null = null;

export const loadEnabledSearchEngines = async (): Promise<SearchEngineItem[]> => {
  if (cachedEngines) return cachedEngines;
  try {
    const data = await fetchGetEnabledSearchEngines();
    cachedEngines = Array.isArray(data) ? data : DEFAULT_ENGINES;
    return cachedEngines;
  } catch {
    return DEFAULT_ENGINES;
  }
};

export const clearSearchEngineCache = () => {
  cachedEngines = null;
};

export const generateSearchEngineCard = (
  searchString: string,
  engines: SearchEngineItem[] = DEFAULT_ENGINES
) => {
  const q = searchString.trim();
  if (!q) return [];
  const encoded = encodeURIComponent(q);
  return engines
    .filter((e) => e.enabled)
    .sort((a, b) => a.sort - b.sort)
    .map((engine) => {
      const sep = engine.baseUrl.includes("?") ? "&" : "?";
      return {
        name: `使用 ${engine.name} 搜索`,
        url: `${engine.baseUrl}${sep}${engine.queryParam}=${encoded}`,
        desc: `在 ${engine.name} 中搜索 「${q}」`,
        id: 8800880000 + engine.id,
        catelog: "搜索引擎",
        logo: engine.logo,
        hide: false,
        isVirtual: true,
      };
    });
};
