import { version } from './package.json';
import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

const newtab = process.env.VAN_NAV_NEWTAB === '1';

export default defineConfig({
  ...(newtab && {
    entrypointsDir: 'newtab-entrypoints',
    outDirTemplate: 'newtab-chrome-mv3',
    zip: { artifactTemplate: 'van-nav-newtab-{{version}}-chrome.zip' },
  }),
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss() as never],
  }),
  manifest: ({ browser }) => newtab ? {
    name: 'Van Nav 新标签页',
    description: '将 Chrome 新标签页换成你的 Van Nav 导航，按分类、标签和拼音搜索书签。',
    permissions: ['storage'],
    version,
  } : ({
    name: 'Van Nav — 智能导航与书签同步',
    description: '连接自建 Van Nav，一键收藏网页，在地址栏输入 vn 搜索，并在多台设备间同步指定文件夹内的书签。',
    version,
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
