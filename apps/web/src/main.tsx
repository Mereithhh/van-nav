import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { applyThemeAttributes, getSavedPreset, getSavedThemeMode } from './lib/theme.ts';
import App from './App.tsx';

// Proactively clear any legacy CRA Workbox service worker & caches so direct "/" visits
// always render the same v3 build as client-side navigation from Admin.
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => Promise.all(regs.map((r) => r.unregister())))
    .catch(() => {});
}
if (typeof caches !== 'undefined') {
  caches
    .keys()
    .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
    .catch(() => {});
}

// Apply saved theme & design preset synchronously before first paint to prevent flash
applyThemeAttributes(getSavedThemeMode('system'), getSavedPreset('classic'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
