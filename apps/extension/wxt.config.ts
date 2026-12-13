import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss() as never],
  }),
  manifest: ({ browser }) => ({
    name: 'Van Nav — 智能导航与书签同步',
    description: '一键收藏网页、地址栏快捷检索 (vn)、跨浏览器（Chrome/Edge/Firefox/Safari）多级书签双向增量同步。',
    version: '3.3.0',
    permissions: ['storage', 'activeTab', 'tabs', 'bookmarks', 'contextMenus', 'alarms'],
    host_permissions: ['<all_urls>'],
    omnibox: { keyword: 'vn' },
    commands: {
      'quick-save-tab': {
        suggested_key: {
          default: 'Alt+Shift+V',
          mac: 'Alt+Shift+V',
        },
        description: '一键收藏当前标签页到 Van Nav',
      },
    },
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'vannav@mereith.com',
              strict_min_version: '115.0',
              data_collection_permissions: {
                required: ['none'],
              },
            },
          },
        }
      : {}),
  }),
});
