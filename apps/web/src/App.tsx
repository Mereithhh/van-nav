import { ChunkBoundary, LiveUpdates } from './components/LiveUpdates.tsx';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ToastProvider } from './lib/toast.tsx';
import { getCachedAdminPath } from './lib/api.ts';
import { HomePage } from './pages/HomePage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';

const AdminLayout = lazy(() =>
  import('./pages/admin/AdminLayout.tsx').then((m) => ({ default: m.AdminLayout })),
);
const ToolsTab = lazy(() =>
  import('./pages/admin/tabs/ToolsTab.tsx').then((m) => ({ default: m.ToolsTab })),
);
const CategoriesTab = lazy(() =>
  import('./pages/admin/tabs/CategoriesTab.tsx').then((m) => ({ default: m.CategoriesTab })),
);
const BookmarksSyncTab = lazy(() =>
  import('./pages/admin/tabs/BookmarksSyncTab.tsx').then((m) => ({ default: m.BookmarksSyncTab })),
);
const SearchEnginesTab = lazy(() =>
  import('./pages/admin/tabs/SearchEnginesTab.tsx').then((m) => ({ default: m.SearchEnginesTab })),
);
const TokensMcpTab = lazy(() =>
  import('./pages/admin/tabs/TokensMcpTab.tsx').then((m) => ({ default: m.TokensMcpTab })),
);
const SettingsTab = lazy(() =>
  import('./pages/admin/tabs/SettingsTab.tsx').then((m) => ({ default: m.SettingsTab })),
);

function RouteFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center text-sm text-[var(--vn-fg-muted)]">
      加载中…
    </div>
  );
}

/**
 * Supports both default `/admin/*` and custom admin paths (e.g. `/manage-x9k2/*`).
 * Go backend already enforces 404 on `/admin*` whenever a custom path is active.
 */
function DynamicAdminRouter() {
  const location = useLocation();
  const segments = location.pathname.split('/').filter(Boolean);
  const firstSegment = segments[0] ? `/${segments[0]}` : getCachedAdminPath();

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/:adminPrefix" element={<AdminLayout adminBasePath={firstSegment} />}>
          <Route index element={<Navigate to="tools" replace />} />
          <Route path="tools" element={<ToolsTab />} />
          <Route path="categories" element={<CategoriesTab />} />
          <Route path="bookmarks" element={<BookmarksSyncTab />} />
          <Route path="search-engines" element={<SearchEnginesTab />} />
          <Route path="tokens" element={<TokensMcpTab />} />
          <Route path="api-token" element={<Navigate to="../tokens" replace />} />
          <Route path="settings" element={<SettingsTab />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <LiveUpdates />
        <ChunkBoundary><DynamicAdminRouter /></ChunkBoundary>
      </BrowserRouter>
    </ToastProvider>
  );
}

export default App;
