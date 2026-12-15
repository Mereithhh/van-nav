import type { Tool } from '@van-nav/contracts';
import { isApplyingBookmarkSync, runBookmarkSync } from '../lib/bookmarkSync.ts';
import { createClientFromConfig, getExtensionConfig } from '../lib/storage.ts';

const SYNC_ALARM_NAME = 'van-nav-auto-sync';
let cachedTools: Tool[] = [];
let cacheUpdatedAt = 0;

async function refreshToolCache(force = false): Promise<Tool[]> {
  if (!force && Date.now() - cacheUpdatedAt < 60_000 && cachedTools.length > 0) {
    return cachedTools;
  }
  const cfg = await getExtensionConfig();
  if (!cfg.baseUrl) return [];
  try {
    const client = createClientFromConfig(cfg);
    const data = cfg.token ? await client.getAdminAll() : await client.getPublicData();
    cachedTools = data.tools || [];
    cacheUpdatedAt = Date.now();
  } catch {
    // keep stale cache
  }
  return cachedTools;
}

async function configureAutoSyncAlarm() {
  const cfg = await getExtensionConfig();
  await browser.alarms.clear(SYNC_ALARM_NAME);
  if (cfg.syncEnabled && cfg.syncIntervalMinutes > 0 && cfg.baseUrl && cfg.token) {
    browser.alarms.create(SYNC_ALARM_NAME, {
      periodInMinutes: Math.max(1, cfg.syncIntervalMinutes),
    });
  }
}

async function quickSaveTab(tab?: Browser.tabs.Tab) {
  const cfg = await getExtensionConfig();
  if (!cfg.baseUrl || !cfg.token) {
    browser.runtime.openOptionsPage();
    return;
  }
  const activeTab =
    tab || (await browser.tabs.query({ active: true, currentWindow: true }))[0];
  if (!activeTab?.url || !/^https?:\/\//i.test(activeTab.url)) return;

  const client = createClientFromConfig(cfg);
  await client.addTool({
    name: activeTab.title || activeTab.url,
    url: activeTab.url,
    logo: activeTab.favIconUrl || '',
    catelog: '快捷收藏',
  });
  await browser.action.setBadgeText({ text: '✓', tabId: activeTab.id });
  setTimeout(() => {
    browser.action.setBadgeText({ text: '', tabId: activeTab.id }).catch(() => {});
  }, 2000);
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    browser.contextMenus.removeAll().then(() => {
      browser.contextMenus.create({
        id: 'vannav-save-page',
        title: '保存当前网页到 Van Nav',
        contexts: ['page'],
      });
      browser.contextMenus.create({
        id: 'vannav-save-link',
        title: '保存此链接到 Van Nav',
        contexts: ['link'],
      });
    });
    configureAutoSyncAlarm();
  });

  browser.contextMenus.onClicked.addListener(async (info, tab) => {
    const cfg = await getExtensionConfig();
    if (!cfg.baseUrl || !cfg.token) {
      browser.runtime.openOptionsPage();
      return;
    }
    const client = createClientFromConfig(cfg);
    if (info.menuItemId === 'vannav-save-link' && info.linkUrl) {
      await client.addTool({
        name: info.selectionText || info.linkUrl,
        url: info.linkUrl,
        catelog: '快捷收藏',
      });
    } else if (info.menuItemId === 'vannav-save-page') {
      await quickSaveTab(tab);
    }
  });

  browser.commands.onCommand.addListener(async (command) => {
    if (command === 'quick-save-tab') {
      await quickSaveTab();
    }
  });

  // Address bar Omnibox search: `vn <query>`
  browser.omnibox.onInputChanged.addListener(async (text, suggest) => {
    const q = text.trim().toLowerCase();
    const tools = await refreshToolCache();
    const matches = tools
      .filter((t) => {
        if (!q) return true;
        return (
          t.name.toLowerCase().includes(q) ||
          t.url.toLowerCase().includes(q) ||
          (t.desc || '').toLowerCase().includes(q) ||
          (t.shortCode || '').toLowerCase().includes(q) ||
          (t.tags || []).some((tg) => tg.toLowerCase().includes(q))
        );
      })
      .slice(0, 8)
      .map((t) => ({
        content: t.url,
        description: `${t.name} — ${t.catelog || 'Van Nav'} (${t.url})`,
      }));
    suggest(matches);
  });

  browser.omnibox.onInputEntered.addListener(async (text) => {
    if (/^https?:\/\//i.test(text)) {
      await browser.tabs.update({ url: text });
      return;
    }
    const cfg = await getExtensionConfig();
    if (cfg.baseUrl) {
      await browser.tabs.update({ url: cfg.baseUrl });
    }
  });

  browser.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === SYNC_ALARM_NAME) {
      await runBookmarkSync().catch(() => {});
    }
  });

  // Debounced auto-sync when browser bookmarks change (suppressed during apply)
  let bookmarkDebounce: ReturnType<typeof setTimeout> | null = null;
  const scheduleDebouncedSync = () => {
    if (isApplyingBookmarkSync()) return;
    if (bookmarkDebounce) clearTimeout(bookmarkDebounce);
    bookmarkDebounce = setTimeout(async () => {
      const cfg = await getExtensionConfig();
      if (cfg.syncEnabled && cfg.baseUrl && cfg.token) {
        await runBookmarkSync().catch(() => {});
      }
    }, 3000);
  };

  browser.bookmarks.onCreated.addListener(scheduleDebouncedSync);
  browser.bookmarks.onChanged.addListener(scheduleDebouncedSync);
  browser.bookmarks.onRemoved.addListener(scheduleDebouncedSync);
  browser.bookmarks.onMoved.addListener(scheduleDebouncedSync);

  browser.storage.onChanged.addListener((changes) => {
    if (changes.vn_ext_config) {
      configureAutoSyncAlarm();
      cachedTools = [];
      cacheUpdatedAt = 0;
    }
  });

  browser.runtime.onMessage.addListener((msg: { type?: string }, _sender, sendResponse) => {
    if (msg?.type === 'SYNC_NOW') {
      runBookmarkSync({ dryRun: false })
        .then((res) => sendResponse({ ok: true, data: res }))
        .catch((err) => sendResponse({ ok: false, error: (err as Error).message }));
      return true;
    }
    if (msg?.type === 'SYNC_PREVIEW') {
      runBookmarkSync({ dryRun: true })
        .then((res) => sendResponse({ ok: true, data: res }))
        .catch((err) => sendResponse({ ok: false, error: (err as Error).message }));
      return true;
    }
    if (msg?.type === 'TEST_CONNECTION') {
      getExtensionConfig()
        .then(async (cfg) => {
          const client = createClientFromConfig(cfg);
          const all = await client.getAdminAll();
          sendResponse({
            ok: true,
            data: {
              title: all.setting?.title || 'Van Nav',
              toolCount: all.tools?.length ?? 0,
              catelogCount: all.catelogs?.length ?? 0,
              revision: all.syncState?.revision ?? 1,
            },
          });
        })
        .catch((err) => sendResponse({ ok: false, error: (err as Error).message }));
      return true;
    }
    return false;
  });

  configureAutoSyncAlarm();
});
