import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss() as never],
  }),
  manifest: ({ browser }) => ({
    name: 'Van Nav — 智能导航与书签同步',
    description: '连接自建 Van Nav，一键收藏网页，在地址栏输入 vn 搜索，并在多台设备间同步指定文件夹内的书签。',
    version: '3.3.2',
    // Chrome uses Van Nav's CORS support and grants activeTab on user gestures.
    permissions: [
      'storage', 'activeTab', 'bookmarks', 'contextMenus', 'alarms',
      ...(browser === 'chrome' ? [] : ['tabs']),
    ],
    ...(browser === 'chrome' ? {} : { host_permissions: ['<all_urls>'] }),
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
